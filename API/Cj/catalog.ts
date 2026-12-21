import { Types } from "mongoose";
import { z } from "zod";
import Product = require("../Model/physicalProductModel");
import type { CjReader } from "./client";
import { catalogCompany, cjCatalogRequest, cjId, refreshIntervalMs } from "./catalogPolicy";
import { readCjProduct, searchCj, warehouseRow } from "./catalogSource";

export { CJ_COUNTRIES } from "./catalogPolicy";

type Request = Omit<z.input<typeof cjCatalogRequest>, "countryCode"> & { companyId: string; countryCode: string };
type Row = NonNullable<ReturnType<typeof warehouseRow>>;
const held = { $ifNull: ["$reservedQuantity", 0] };
const revision = { $add: [{ $ifNull: ["$__v", 0] }, 1] };

function owner(companyId: string) {
  const company = catalogCompany();
  if (!company || !company.equals(companyId)) throw new Error("CJ_COMPANY_UNAVAILABLE");
  return company;
}

// Network reads never hold a transaction. If a webhook refresh overtook a
// slower search, its newer observation wins. Recompute stock against *current*
// holds in MongoDB, and keep enough on hand to release or settle every hold.
function synchronize(company: Types.ObjectId, row: Row, observed: Date, upsert: boolean) {
  const { stockQuantity, ...fields } = row;
  const { SKU, cjPid, cjVid, cjCountryCode } = row;
  return { updateOne: {
    filter: { company, SKU, cjPid, cjVid, cjCountryCode, ...(!upsert && { cjMarkupBps: row.cjMarkupBps }) },
    upsert,
    update: [{ $replaceWith: { $cond: [
      { $gt: ["$cjSyncedAt", observed] }, "$$ROOT",
      { $mergeObjects: ["$$ROOT", { $literal: fields }, {
        stockQuantity: { $max: [held, stockQuantity] }, reservedQuantity: held,
        status: { $cond: [{ $gte: [stockQuantity, held] }, "Available", "Unavailable"] },
        cjSyncedAt: observed, cjRefreshRetryAt: null, __v: revision, createdAt: { $ifNull: ["$createdAt", "$$NOW"] }, updatedAt: "$$NOW",
      }] },
    ] } }],
  } };
}

function retire(filter: object, observed: Date) {
  return { updateMany: {
    filter: { ...filter, cjSyncedAt: { $lte: observed } },
    update: [{ $set: { status: "Unavailable", stockQuantity: held, cjSyncedAt: observed, cjRefreshRetryAt: null, updatedAt: "$$NOW", __v: revision } }],
  } };
}

type Change = ReturnType<typeof synchronize | typeof retire>;
async function publish(changes: Change[]) {
  if (!changes.length) return;
  await Product.db.transaction(async session => {
    await Product.collection.bulkWrite(changes, { session, maxTimeMS: 10_000 });
  }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" }, maxCommitTimeMS: 5000 });
}

/** An explicit import owns only the requested page, never the entire store. */
export async function syncCjCatalog(client: CjReader, { companyId, ...input }: Request) {
  const company = owner(companyId);
  const options = cjCatalogRequest.parse(input);
  const { countryCode, markupBps } = options;
  const { ids, totalPages } = await searchCj(client, options);
  const changes: Change[] = [];
  let products = 0, variants = 0, unavailable = 0;
  for (const pid of ids) {
    const observed = new Date();
    const item = await readCjProduct(client, pid, countryCode);
    const listed: string[] = [];
    for (const variant of item.variants ?? []) {
      const row = warehouseRow(item, variant, company.toHexString(), countryCode, markupBps);
      if (!row) { unavailable++; continue; }
      if (++variants > 2500) throw new Error("CJ_IMPORT_LIMIT");
      changes.push(synchronize(company, row, observed, true));
      listed.push(row.cjVid);
    }
    if (listed.length) products++;
    // A formerly available option may disappear from country-filtered results.
    changes.push(retire({ company, cjPid: pid, cjCountryCode: countryCode, cjVid: { $exists: true, $nin: listed } }, observed));
  }
  await publish(changes);
  return { products, variants, unavailable, totalPages };
}

const selector = z.strictObject({ pid: cjId.optional(), vid: cjId.optional() })
  .refine(value => value.pid || value.vid);

/** Webhooks are hints, not write authority. Never import new products or
 * new warehouses on a background refresh, even with a valid signature. */
export async function refreshCjCatalog(client: CjReader, companyId: string, hint: z.input<typeof selector>) {
  const company = owner(companyId);
  const { pid, vid } = selector.parse(hint);
  const scope = { company, cjVid: vid ?? { $exists: true }, ...(pid && { cjPid: pid }) };
  const observed = new Date();
  const existing = await Product.find(scope).select("cjVid cjPid cjCountryCode cjMarkupBps").lean();
  const productId = existing[0]?.cjPid;
  if (!productId) return 0;
  if (existing.some(row => row.cjPid !== productId)) throw new Error("CJ_AMBIGUOUS_PRODUCT");
  const item = await readCjProduct(client, productId).catch(async (error: unknown) => {
    // A persistently failing product must not monopolize the oldest-first
    // scheduler. Do not extend its storefront freshness while backing off.
    await Product.updateMany({ ...scope, cjSyncedAt: { $lte: observed } },
      { $max: { cjRefreshRetryAt: new Date(Date.now() + 300_000) } }, { timestamps: false });
    throw error;
  });
  const byId = new Map(item.variants?.map(row => [row.vid, row]));
  const changes = existing.map(record => {
    const variant = record.cjVid && byId.get(record.cjVid);
    const updated = variant && record.cjCountryCode && record.cjMarkupBps != null &&
      warehouseRow(item, variant, company.toHexString(), record.cjCountryCode, record.cjMarkupBps);
    if (!updated) return retire({ company, _id: record._id }, observed);
    return synchronize(company, updated, observed, false);
  });
  await publish(changes);
  return existing.length;
}

export async function dueCatalogRefresh(companyId: string, limit: number): Promise<string[]> {
  const company = owner(companyId);
  const pending = await Product.aggregate<{ _id: string }>([
    { $match: { company, cjVid: { $exists: true }, cjSyncedAt: { $lte: new Date(Date.now() - refreshIntervalMs()) },
      cjRefreshRetryAt: { $not: { $gt: new Date() } } } },
    { $group: { _id: "$cjPid", oldest: { $min: "$cjSyncedAt" } } },
    { $sort: { oldest: 1, _id: 1 } }, { $limit: z.int().min(1).max(100).parse(limit) },
  ], { maxTimeMS: 2500 });
  return pending.map(item => item._id);
}
