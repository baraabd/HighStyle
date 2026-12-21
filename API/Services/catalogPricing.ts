import { cjId, publishedCjScope } from "../Cj/catalogPolicy";
import type { PurchaseFields } from "../Utilities/purchaseFields";
import type { ClientSession } from "mongoose";
import type { ProductType } from "../Domain/commerceContracts";
import { discountedMinor } from "../shared/catalogMoney.js";
import CustomError = require("../Utilities/CustomError");
import { objectId } from "../Security/access";
import { availableQuantity } from "../Domain/inventory";

export type CartLine = { ProductID?: unknown; _id?: unknown; quantity: unknown; color?: string | null; size?: string | null };
type CatalogItem = PurchaseFields & {
  _id: unknown; category?: unknown; title: string; price: unknown; discount?: unknown; status: string;
  cjVid?: string | null; cjCountryCode?: string | null; company?: unknown;
  bgProductId?: number | null; colors?: readonly string[]; sizes?: readonly string[]; images?: readonly string[] | null;
  stockQuantity?: unknown; reservedQuantity?: unknown;
};

function quantity(value: unknown, allowZero = false) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < (allowZero ? 0 : 1) || value > 99) {
    throw new CustomError("Quantity must be an integer between 1 and 99 (0 removes an item)", 400);
  }
  return value;
}

function moneyMinor(value: unknown, discount: unknown = 0) {
  const cents = discountedMinor(value, discount);
  if (cents === null) throw new CustomError("Catalog price or discount is invalid", 400);
  return cents;
}

export const MAX_CART_LINES = 100;

function validateLines(lines: CartLine[]) {
  if (!Array.isArray(lines) || lines.length > MAX_CART_LINES) throw new CustomError(`A cart may contain at most ${MAX_CART_LINES} lines`, 400);
}

function indexCatalog(physical: CatalogItem[], digital: CatalogItem[]) {
  const catalog = new Map<string, { product: CatalogItem; type: ProductType } | null>();
  for (const [records, type] of [[physical, "PHYSICAL"], [digital, "DIGITAL"]] as const) {
    for (const product of records) {
      const id = objectId(product._id);
      catalog.set(id, catalog.has(id) ? null : { product, type });
    }
  }
  return catalog;
}

function resolveVariant(line: CartLine, catalog: ReturnType<typeof indexCatalog>) {
  const id = objectId(line.ProductID, "Product");
  const entry = catalog.get(id);
  if (entry === null) throw new CustomError("Ambiguous catalog reference", 400);
  if (!entry || entry.product.bgProductId || entry.product.status !== "Available") throw new CustomError("A product is unavailable", 400);
  const { product, type } = entry;
  for (const [value, options, label] of [[line.color, product.colors, "color"], [line.size, product.sizes, "size"]] as const) {
    if (options?.length ? value == null || !options.includes(value) : !!value) throw new CustomError(`Select a valid product ${label}`, 400);
    if (value != null && (typeof value !== "string" || value.length > 100)) throw new CustomError(`Invalid ${label}`, 400);
  }
  const stock = type === "DIGITAL" ? Infinity : availableQuantity(product);
  return { id, product, type, stock, count: quantity(line.quantity), unitAmountMinor: moneyMinor(product.price, product.discount ?? 0) };
}

/** Client title, price, image and totals are never trusted. */
function calculateCart(lines: CartLine[], physical: CatalogItem[], digital: CatalogItem[], includePurchaseFields = false) {
  validateLines(lines);
  const catalog = indexCatalog(physical, digital);
  const quantities = new Map<string, number>();
  let amountMinor = 0;
  const products = lines.map(line => {
    const { id, product, type, stock, count, unitAmountMinor } = resolveVariant(line, catalog);
    const requested = (quantities.get(id) || 0) + count;
    quantities.set(id, requested);
    if (requested > stock) throw new CustomError("Requested quantity exceeds available stock", 409);
    const totalAmountMinor = unitAmountMinor * count;
    amountMinor += totalAmountMinor;
    if (!Number.isSafeInteger(amountMinor) || amountMinor > 99_999_999) throw new CustomError("Cart amount exceeds supported limit", 400);
    return {
      ...(line._id ? { _id: objectId(line._id, "Cart line") } : {}),
      ...(product.cjVid && {
        cjCountryCode: product.cjCountryCode,
        ...(includePurchaseFields && { cjVid: cjId.parse(product.cjVid), cjCompanyId: objectId(product.company, "Company") }),
      }),
      ProductID: id, productType: type, title: product.title,
      warrantyMonths: product.warrantyMonths, manualText: product.manualText,
      categoryId: product.category ? objectId(product.category, "Category") : null,
      price: unitAmountMinor / 100, quantity: count,
      color: line.color || "", size: line.size || "", image: product.images?.[0] || "",
      totalAmount: totalAmountMinor / 100, unitAmountMinor, totalAmountMinor,
    };
  });
  return { products, amountMinor, totalAmount: amountMinor / 100 };
}

/** A saved variant competes only with active quantities, never with other saved items. */
export function quoteSavedLines<T extends CartLine>(saved: T[], active: CartLine[], physical: CatalogItem[], digital: CatalogItem[]) {
  const catalog = indexCatalog(physical, digital);
  const quantities = new Map<string, number>();
  for (const line of active) {
    const id = String(line.ProductID);
    quantities.set(id, (quantities.get(id) ?? 0) + quantity(line.quantity));
  }
  return saved.map(line => {
    try {
      const { id, count, stock, unitAmountMinor } = resolveVariant(line, catalog);
      const available = active.length < MAX_CART_LINES && (quantities.get(id) ?? 0) + count <= stock;
      return { ...line, currentPrice: unitAmountMinor / 100, available };
    } catch (error) {
      // A discontinued variant must remain removable and cannot hide other saved items.
      if (!(error instanceof CustomError)) throw error;
      return { ...line, currentPrice: null, available: false };
    }
  });
}

type PricingOptions = { session?: ClientSession; includePurchaseFields?: boolean };
async function loadCatalog(lines: CartLine[], { session, includePurchaseFields }: PricingOptions = {}): Promise<[CatalogItem[], CatalogItem[]]> {
  validateLines(lines);
  const ids = [...new Set(lines.map(line => objectId(line.ProductID, "Product")))];
  if (!ids.length) return [[], []];
  const Physical: typeof import("../Model/physicalProductModel") = require("../Model/physicalProductModel");
  const Digital: typeof import("../Model/digitalProductModel") = require("../Model/digitalProductModel");
  const filter = { _id: { $in: ids } };
  const fields = { title: 1, category: 1, price: 1, discount: 1, status: 1, images: { $slice: 1 },
    ...(includePurchaseFields ? { warrantyMonths: 1, manualText: 1 } : {}) };
  const physicalQuery = Physical.find({ ...filter, ...publishedCjScope() }, {
    ...fields, cjVid: 1, cjCountryCode: 1, company: 1, bgProductId: 1, colors: 1, sizes: 1, stockQuantity: 1, reservedQuantity: 1,
  }).session(session ?? null).lean();
  const digitalQuery = Digital.find(filter, fields).session(session ?? null).lean();
  // MongoDB transactions require sequential operations on their shared session.
  return session ? [await physicalQuery, await digitalQuery] : Promise.all([physicalQuery, digitalQuery]);
}

async function priceCart(lines: CartLine[], options?: PricingOptions) {
  return calculateCart(lines, ...await loadCatalog(lines, options), options?.includePurchaseFields);
}

export async function watchSavedLines<T extends CartLine>(saved: T[], active: CartLine[]) {
  if (!saved.length) return [];
  return quoteSavedLines(saved, active, ...await loadCatalog(saved));
}

export { quantity, moneyMinor, calculateCart, priceCart };
