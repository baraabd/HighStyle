import { commonArrival } from "../shared/catalogDiscovery.js";
import type { ClientSession } from "mongoose";
import type { ProductType } from "../Domain/commerceContracts";
import { discountedMinor } from "../shared/catalogMoney.js";
import CustomError = require("../Utilities/CustomError");
import { objectId } from "../Security/access";
import { availableQuantity } from "../Domain/inventory";

export type CartLine = { ProductID?: unknown; _id?: unknown; quantity: unknown; color?: string | null; size?: string | null };
type CatalogItem = {
  _id: unknown; title: string; price: unknown; discount?: unknown; status: string;
  tags?: readonly string[] | null; company?: unknown; bgProductId?: number | null; colors?: readonly string[]; sizes?: readonly string[]; images?: readonly string[] | null;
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

function validateLines(lines: CartLine[]) {
  if (!Array.isArray(lines) || lines.length > 100) throw new CustomError("A cart may contain at most 100 lines", 400);
}

/** Client title, price, image and totals are never trusted. */
function calculateCart(lines: CartLine[], physical: CatalogItem[], digital: CatalogItem[]) {
  validateLines(lines);
  const catalog = new Map<string, { product: CatalogItem; type: ProductType }>();
  for (const [records, type] of [[physical, "PHYSICAL"], [digital, "DIGITAL"]] as const) {
    for (const product of records) {
      const id = objectId(product._id);
      if (catalog.has(id)) throw new CustomError("Ambiguous catalog reference", 400);
      catalog.set(id, { product, type });
    }
  }
  const quantities = new Map<string, number>();
  // Number merchants per cart without disclosing company identifiers.
  const groups = new Map<string, number>();
  const estimates: CatalogItem["tags"][] = [];
  let amountMinor = 0;
  const products = lines.map(line => {
    const id = objectId(line.ProductID, "Product");
    const entry = catalog.get(id);
    if (!entry || entry.product.bgProductId || entry.product.status !== "Available") throw new CustomError("A product is unavailable", 400);
    const { product, type } = entry;
    const count = quantity(line.quantity);
    const discount = product.discount ?? 0;
    for (const [value, options, label] of [[line.color, product.colors, "color"], [line.size, product.sizes, "size"]] as const) {
      if (options?.length && (value == null || !options.includes(value))) throw new CustomError(`Select a valid product ${label}`, 400);
      if (value != null && (typeof value !== "string" || value.length > 100)) throw new CustomError(`Invalid ${label}`, 400);
    }
    const requested = (quantities.get(id) || 0) + count;
    quantities.set(id, requested);
    if (type === "PHYSICAL" && requested > availableQuantity(product)) throw new CustomError("Requested quantity exceeds available stock", 409);
    const unitAmountMinor = moneyMinor(product.price, discount);
    const totalAmountMinor = unitAmountMinor * count;
    amountMinor += totalAmountMinor;
    if (!Number.isSafeInteger(amountMinor) || amountMinor > 99_999_999) throw new CustomError("Cart amount exceeds supported limit", 400);
    if (type === "PHYSICAL") estimates.push(product.tags);
    const merchant = String(product.company ?? "");
    if (type === "PHYSICAL" && !groups.has(merchant)) groups.set(merchant, groups.size + 1);
    const fulfillmentGroup = type === "DIGITAL" ? 0 : groups.get(merchant) ?? null;
    return {
      fulfillmentGroup,
      ...(line._id ? { _id: objectId(line._id, "Cart line") } : {}),
      ProductID: id, productType: type, title: product.title,
      price: unitAmountMinor / 100, quantity: count,
      color: line.color || "", size: line.size || "", image: product.images?.[0] || "",
      totalAmount: totalAmountMinor / 100, unitAmountMinor, totalAmountMinor,
    };
  });
  return { products, arrivals: commonArrival(estimates), amountMinor, totalAmount: amountMinor / 100 };
}

async function priceCart(lines: CartLine[], { session }: { session?: ClientSession } = {}) {
  validateLines(lines);
  const ids = [...new Set(lines.map(line => objectId(line.ProductID, "Product")))];
  if (!ids.length) return { products: [], arrivals: [], amountMinor: 0, totalAmount: 0 };
  const Physical: typeof import("../Model/physicalProductModel") = require("../Model/physicalProductModel");
  const Digital: typeof import("../Model/digitalProductModel") = require("../Model/digitalProductModel");
  const filter = { _id: { $in: ids } };
  const fields = { company: 1, title: 1, price: 1, discount: 1, status: 1, images: { $slice: 1 } };
  const physicalQuery = Physical.find(filter, {
    ...fields, tags: 1, bgProductId: 1, colors: 1, sizes: 1, stockQuantity: 1, reservedQuantity: 1,
  }).session(session ?? null).lean();
  const digitalQuery = Digital.find(filter, fields).session(session ?? null).lean();
  // MongoDB transactions require sequential operations on their shared session.
  const [physical, digital] = session ? [await physicalQuery, await digitalQuery] : await Promise.all([physicalQuery, digitalQuery]);
  return calculateCart(lines, physical, digital);
}

export { quantity, moneyMinor, calculateCart, priceCart };
