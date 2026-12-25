import { parse } from "csv-parse/sync";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import { z } from "zod";
import { cents, code, country, RuleError, type Feature } from "../core.ts";
import { eu } from "./02.ts";
const integer = z
  .union([
    z.int(),
    z
      .string()
      .regex(/^-?\d+$/)
      .transform(Number),
  ])
  .pipe(z.int());
const item = z.object({
  provider: z.enum(["syncee", "bigbuy", "spocket"]),
  supplierSku: code,
  sku: code.optional(),
  warehouseCountry: country,
  estimatedDispatchDays: integer.pipe(cents),
  stockQty: integer.transform((x) => Math.max(0, x)).pipe(cents),
  wholesaleCostCents: integer.pipe(cents),
  shippingCents: integer.pipe(cents).default(0),
});
export type RawSupplierFeedItem = z.input<typeof item>;
export function normalizeEuSupplierFeed(
  items: RawSupplierFeedItem[],
  maxDispatchDays = 5,
) {
  const limit = z.int().min(0).max(5).parse(maxDispatchDays);
  return z
    .array(item)
    .max(1000)
    .parse(items)
    .map((v) => ({
      ...v,
      sku: v.sku ?? v.supplierSku,
      eligibleForFastEuShipping:
        eu.has(v.warehouseCountry) &&
        v.estimatedDispatchDays <= limit &&
        v.stockQty > 0,
      suggestedCents: Math.ceil(
        ((v.wholesaleCostCents + v.shippingCents) * 100) / 75,
      ),
    }));
}
export function readFeed(input: unknown) {
  if (Array.isArray(input)) return normalizeEuSupplierFeed(input);
  const raw = z.string().max(450000).parse(input).trim();
  if (raw.startsWith("<")) {
    if (/<!/i.test(raw) || XMLValidator.validate(raw) !== true)
      throw new RuleError("Invalid or unsupported XML");
    const doc = new XMLParser({
      processEntities: false,
      parseTagValue: false,
      isArray: (_, path) => path === "feed.item",
    }).parse(raw);
    return normalizeEuSupplierFeed(doc?.feed?.item);
  }
  return normalizeEuSupplierFeed(
    parse(raw, {
      columns: true,
      bom: true,
      trim: true,
      skip_empty_lines: true,
    }),
  );
}
export default {
  title: "Supplier feeds",
  description:
    "Preview normalized JSON, CSV or XML. Approve by supplier SKU. Ineligible approvals disable old offers. Suggested price assumes 25% margin before VAT.",
  example: {
    approve: [],
    feed: [
      {
        provider: "bigbuy",
        supplierSku: "BB1",
        sku: "R1",
        warehouseCountry: "es",
        estimatedDispatchDays: 3,
        stockQty: 12,
        wholesaleCostCents: 1500,
        shippingCents: 250,
      },
    ],
  },
  async run(input, db) {
    const { feed, approve } = z
      .object({ feed: z.unknown(), approve: z.array(code) })
      .parse(input);
    const offers = readFeed(feed);
    return db.transaction(async (tx) => {
      const result = [];
      for (const o of offers) {
        const key = [o.sku, o.provider, o.warehouseCountry];
        const previous = (
          await tx.query<{ available: number; unit_cost: number }>(
            "SELECT available,unit_cost FROM supplier_products WHERE sku=$1 AND supplier=$2 AND warehouse=$3 FOR UPDATE",
            key,
          )
        ).rows[0];
        const selected = approve.includes(o.supplierSku);
        if (selected) {
          if (!o.eligibleForFastEuShipping)
            await tx.query(
              "UPDATE supplier_products SET approved=false,available=0 WHERE sku=$1 AND supplier=$2 AND warehouse=$3",
              key,
            );
          else {
            const held = (
              await tx.query<{ qty: number }>(
                `SELECT coalesce(sum(count),0)::integer qty FROM reservations WHERE sku=$1 AND decision->>'selectedSupplierCode'=$2 AND decision->>'warehouse'=$3`,
                key,
              )
            ).rows[0].qty;
            await tx.query(
              `INSERT INTO supplier_products VALUES($1,$2,$3,$4,$5,$6,$7,$8,true)
 ON CONFLICT(sku,supplier,warehouse) DO UPDATE SET supplier_sku=excluded.supplier_sku,available=excluded.available,unit_cost=excluded.unit_cost,shipping=excluded.shipping,days=excluded.days,approved=true`,
              [
                ...key,
                o.supplierSku,
                Math.max(0, o.stockQty - held),
                o.wholesaleCostCents,
                o.shippingCents,
                o.estimatedDispatchDays,
              ],
            );
          }
        }
        result.push({ ...o, previous: previous ?? null, applied: selected });
      }
      return result;
    });
  },
} satisfies Feature;
