import { z } from "zod";

export const positiveId = z.number().int().positive();
const label = z.string().trim().min(1).max(300);
const shortText = z.string().trim().max(128);
const description = z.string().max(32_768).nullish();
export const decimal = z.union([z.number(), z.string()]).transform(String)
  .pipe(z.string().regex(/^\d{1,7}(?:\.\d{1,2}0*)?$/))
  .transform(value => Math.round(Number(value) * 100));
const photo = z.object({ src: z.url({ protocol: /^https$/ }).max(2048) });

const unit = z.object({
  id: positiveId,
  sku: shortText,
  regular_price: decimal.nullish(),
  sale_price: decimal.nullish(),
  stock_quantity: z.number().int().nonnegative().nullish(),
  in_stock: z.boolean(),
  stock_status: z.string().optional(),
  barcode: shortText.nullish(),
  hs_code: shortText.nullish(),
});
const condition = z.object({ name: label });
const variation = unit.extend({
  attributes: z.array(z.object({ name: label, option: label })).default([]),
  image: photo.nullish(),
});
export const product = unit.extend({
  type: z.enum(["simple", "variable"]),
  name: label,
  description,
  vendor: z.object({ id: positiveId }).nullish(),
  condition: condition.nullish(),
  conditions: z.array(condition).nullish(),
  images: z.array(photo).default([]),
  variations: z.array(variation).default([]),
});

export function vendorIds(): Set<number> {
  const values = process.env.BG_VENDOR_IDS?.split(",").map(value => value.trim());
  if (!values?.length || values.some(value => !/^\d+$/.test(value) || !positiveId.safeParse(Number(value)).success)) {
    throw new Error("BG_VENDOR_IDS_REQUIRED");
  }
  return new Set(values.map(Number));
}

type Product = z.infer<typeof product>;
type Variation = z.infer<typeof variation>;

function inStock(item: z.infer<typeof unit>) {
  return item.in_stock && (item.stock_status === undefined || /^in[ _-]?stock$/i.test(item.stock_status));
}

function skuRow(item: Product, vendorId: number, variant?: Variation) {
  const selected = variant ?? item;
  const cost = selected.sale_price || selected.regular_price;
  if (!selected.sku || !cost) throw new Error("BG_INVALID_SKU_OR_PRICE");
  const conditions = [item.condition, ...(item.conditions ?? [])].flatMap(value => value ? [value.name] : []);
  const images = [...new Set([...(variant?.image ? [variant.image] : []), ...item.images].map(image => image.src))];
  const options = (key: RegExp) => variant?.attributes.filter(attribute => key.test(attribute.name))
    .map(attribute => attribute.option) ?? [];
  return {
    SKU: 'BG:' + selected.sku,
    title: item.name,
    description: (item.description ?? "").replace(/<[^<>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 4000),
    images: images.slice(0, 5),
    sizes: options(/^(?:pa_)?size$/i),
    colors: options(/^(?:pa_)?colou?r$/i),
    stockQuantity: inStock(item) && inStock(selected) ? selected.stock_quantity ?? 0 : 0,
    bgProductId: item.id,
    bgVariationId: variant?.id ?? 0,
    bgVendorId: vendorId,
    bgEan: selected.barcode ?? "",
    bgHsCode: (selected.hs_code || item.hs_code || "").replace(/[. ]/g, ""),
    bgCostCents: cost,
    bgReturnable: conditions.length > 0 && conditions.every(name => /^(?:new|brand new|new with tags)$/i.test(name)),
  };
}

export type CatalogRow = ReturnType<typeof skuRow>;

export function* productRows(item: Product, allowed: ReadonlySet<number>): Generator<CatalogRow, undefined> {
  if (!item.vendor || !allowed.has(item.vendor.id)) return;
  if (item.type === "simple") {
    if (item.variations.length) throw new Error("BG_PRODUCT_TYPE_CONFLICT");
    yield skuRow(item, item.vendor.id);
    return;
  }
  const ids = new Set<number>();
  for (const variant of item.variations) {
    if (ids.has(variant.id)) throw new Error("BG_DUPLICATE_VARIATION");
    ids.add(variant.id);
    yield skuRow(item, item.vendor.id, variant);
  }
}

// Feed formats are flattened at the boundary, with one record per saleable SKU.
const numericColumn = z.string().trim().regex(/^\d+$/).transform(Number);
const optionalColumn = z.string().trim().nullish().transform(value => value || undefined);
const columns = z.object({
  product_id: numericColumn,
  variation_id: z.union([numericColumn, z.literal("")]).optional(),
  vendor_id: numericColumn,
  sku: shortText,
  name: label,
  description,
  regular_price: z.string(),
  sale_price: optionalColumn,
  stock_quantity: numericColumn,
  condition: optionalColumn,
  barcode: optionalColumn,
  hs_code: optionalColumn,
  image_url: optionalColumn,
  size: optionalColumn,
  color: optionalColumn,
});

export function parseFeedRow(input: unknown, allowed: ReadonlySet<number>): CatalogRow | undefined {
  const row = columns.parse(input);
  const fields = {
    ...row, id: row.product_id, in_stock: row.stock_quantity > 0,
    type: row.variation_id ? "variable" : "simple",
    vendor: { id: row.vendor_id },
    condition: row.condition ? { name: row.condition } : undefined,
    images: row.image_url ? [{ src: row.image_url }] : [],
  };
  const attributes = ["size", "color"] as const;
  const variations = row.variation_id ? [{ ...fields, id: row.variation_id,
    attributes: attributes.flatMap(name => row[name] ? [{ name, option: row[name] }] : []),
  }] : [];
  return productRows(product.parse({ ...fields, variations }), allowed).next().value;
}
