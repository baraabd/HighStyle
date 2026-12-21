import { cjRetailCents, safeCjPhoto } from "../shared/cjCatalog.js";
import { createHash } from "node:crypto";
import { z } from "zod";
import { CjApiError, type CjReader } from "./client";
import { cjId, type CjCountry, type cjCatalogRequest } from "./catalogPolicy";

type Selection = z.output<typeof cjCatalogRequest>;
const warehouses = z.array(z.object({ countryCode: z.string(), disabled: z.boolean() }));
const results = z.object({
  totalPages: z.int().nonnegative(),
  content: z.array(z.object({ productList: z.array(z.object({ id: cjId.max(50) })) })),
});

export async function searchCj(client: CjReader, options: Selection) {
  const { countryCode, keyword, page, size, trending } = options;
  const enabled = warehouses.parse(await client.get("/product/globalWarehouseList"));
  if (!enabled.some(item => item.countryCode === countryCode && !item.disabled)) {
    throw new Error("CJ_WAREHOUSE_UNAVAILABLE");
  }
  const data = results.parse(await client.get("/product/listV2", {
    countryCode, page, size, verifiedWarehouse: 1, startWarehouseInventory: 1,
    ...(keyword && { keyWord: keyword }),
    ...(trending && { productFlag: 0 }), orderBy: 1, sort: "desc",
  }));
  const ids = [...new Set(data.content.flatMap(section => section.productList.map(item => item.id)))];
  if (ids.length > size) throw new Error("CJ_PAGE_TOO_LARGE");
  return { ids, totalPages: data.totalPages };
}

const stock = z.array(z.object({
  countryCode: z.string(), verifiedWarehouse: z.number().nullish(),
  cjInventory: z.int().min(0).max(2_147_483_647).nullish(),
  totalInventory: z.int().nonnegative().nullish(),
}));
const stockByVid = z.object({ variantInventories: z.array(z.object({ vid: cjId, inventory: stock })) });
const detail = z.object({
  pid: cjId, status: z.union([z.string(), z.int()]),
  productNameEn: z.string().nullish(), productKeyEn: z.string().nullish(), categoryName: z.string().nullish(),
  description: z.string().nullish(), bigImage: z.string().nullish(), productImageSet: z.array(z.string()).nullish(),
  variants: z.array(z.object({
    vid: cjId.max(50), pid: cjId, variantSku: z.string().trim().min(1).max(200),
    variantKey: z.string().nullish(), variantImage: z.string().nullish(),
    variantSellPrice: z.union([z.string(), z.number()]).nullish(), inventories: stock.nullish(),
  })).max(2000).nullable(),
});
type Detail = z.output<typeof detail>;
type Variant = NonNullable<Detail["variants"]>[number];

// Use one read per product, not one read per size. The stock endpoint is a
// fallback for responses without inline inventory, never for a reported zero.
export async function readCjProduct(client: CjReader, pid: string, countryCode?: CjCountry) {
  const response = await client.get("/product/query", { pid, ...(countryCode && { countryCode }) }).catch((error: unknown) => {
    // Definitive provider delistings retire existing options. A timeout or
    // malformed response must fail the page instead of clearing its stock.
    if (error instanceof CjApiError && (error.cjCode === 1602001 || error.cjCode === 1602002)) {
      return { pid, status: "removed", variants: [] };
    }
    throw error;
  });
  const item = detail.parse(response);
  if (item.pid !== pid) throw new Error("CJ_PRODUCT_MISMATCH");
  const variants = item.variants ?? [];
  if (variants.some(row => row.pid !== pid) || new Set(variants.map(row => row.vid)).size !== variants.length) {
    throw new Error("CJ_VARIANT_MISMATCH");
  }
  if (String(item.status) === "3" && variants.some(row => !row.inventories)) {
    const { variantInventories } = stockByVid.parse(await client.get("/product/stock/getInventoryByPid", { pid }));
    const byId = new Map(variantInventories.map(row => [row.vid, row.inventory]));
    if (byId.size !== variantInventories.length) throw new Error("CJ_DUPLICATE_INVENTORY");
    for (const row of variants) row.inventories ??= byId.get(row.vid) ?? [];
  }
  return item;
}

function clean(value: string | undefined | null, max: number) {
  return (value ?? "").slice(0, 32_768).replace(/<[^<>]*>/g, " ").replace(/[<>\x00-\x1f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

// Mark up the actual variant USD cost, not the low end of a listing's price
// range. Round up fractional cents before applying the basis points.
function pricing(value: Variant["variantSellPrice"], markupBps: number) {
  const parts = /^(\d{1,7})(?:\.(\d{1,6}))?$/.exec(String(value));
  if (!parts) return;
  const cjCostCents = Number(parts[1]) * 100 + Math.ceil(Number((parts[2] ?? "").padEnd(6, "0")) / 10_000);
  const price = cjRetailCents(cjCostCents, markupBps) / 100;
  if (price > 0 && price <= 1_000_000) return { cjCostCents, price };
}

export function warehouseRow(item: Detail, variant: Variant, companyId: string, country: CjCountry, markupBps: number) {
  const locations = variant.inventories?.filter(inv => inv.countryCode === country) ?? [];
  const [inventory] = locations;
  const title = clean(item.productNameEn, 200);
  const prices = pricing(variant.variantSellPrice, markupBps);
  // Exclude factory/other-country stock even where totalInventory is higher.
  if (String(item.status) !== "3" || !title || !prices || locations.length !== 1 ||
      inventory.verifiedWarehouse !== 1 || !inventory.cjInventory) return;
  const stockQuantity = Math.min(inventory.cjInventory, inventory.totalInventory ?? inventory.cjInventory);
  const images = [...new Set([variant.variantImage, item.bigImage, ...(item.productImageSet ?? [])].filter(safeCjPhoto))].slice(0, 5);
  if (!stockQuantity || !images.length) return;
  const key = clean(variant.variantKey, 200);
  const labels = (item.productKeyEn ?? "").split("-").map(axis => axis.trim().toLowerCase());
  const options = key.split("-").map(value => value.trim());
  const axis = (name: RegExp) => {
    const value = options[labels.findIndex(label => name.test(label))];
    return labels.length === options.length && value && value.length <= 100 ? [value] : [];
  };
  const id = createHash("sha256").update(companyId + "/" + variant.vid).digest("hex").slice(0, 32);
  return {
    SKU: "CJ:" + country + ":" + id, stockQuantity, ...prices, discount: 0, images,
    title: key ? title + " · " + key : title, description: clean(item.description, 4000),
    tags: ["CJ", country, clean(item.categoryName, 200), key].filter(Boolean),
    sizes: axis(/^size$/), colors: axis(/^colou?r$/),
    cjPid: item.pid, cjVid: variant.vid, cjSku: variant.variantSku, cjVariantKey: key,
    cjCountryCode: country, cjMarkupBps: markupBps,
  };
}
