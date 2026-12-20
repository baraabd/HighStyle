import { Injectable } from "@nestjs/common";
import { promisify } from "node:util";
import { deserialize, serialize } from "node:v8";
import { deflateRaw, inflateRaw } from "node:zlib";
import { Types, type Model } from "mongoose";
import { z } from "zod";
import { FeedService } from "./feed.service";
import type { CatalogRow } from "./products";
import { BrandsGatewayClient } from "./supplier";

const sources = z.enum(["REST", "CSV", "XML"]);
type Source = z.infer<typeof sources>;
type Run = {
  company: Types.ObjectId;
  source: Source;
  activeKey?: string;
  status: "RUNNING" | "SUCCEEDED" | "FAILED";
  leaseUntil?: Date;
  errorCode?: string;
  count: number;
};
const runs: Model<Run> = require("../../Model/syncRunModel");
const products: Model<CatalogRow> = require("../../Model/physicalProductModel");
const leaseUntil = () => new Date(Date.now() + 5 * 60_000);
const compress = promisify(deflateRaw);
const expand = promisify(inflateRaw);
const maxStagedBytes = 96 * 1024 * 1024;

function failure(error: unknown) {
  if (error instanceof Error && /^BG_[A-Z0-9_]+$/.test(error.message)) return error.message;
  if (error instanceof z.ZodError) return "BG_INVALID_RECORD";
  if (error instanceof Error && "code" in error && error.code === 11000) return "BG_SKU_CONFLICT";
  if (error instanceof Error && (error.name === "MongoOperationTimeoutError" ||
      ("code" in error && (error.code === 50 || error.code === 290)))) return "BG_PUBLISH_TIMEOUT";
  return "BG_SYNC_FAILED";
}

async function startRun(source: Source, company: Types.ObjectId) {
  const activeKey = "BG:" + company;
  await runs.updateOne({ activeKey, status: "RUNNING", leaseUntil: { $lte: new Date() } }, {
    $set: { status: "FAILED", errorCode: "BG_LEASE_EXPIRED" }, $unset: { activeKey: 1, leaseUntil: 1 },
  });
  try {
    return await runs.create({ company, activeKey, source, status: "RUNNING", count: 0, leaseUntil: leaseUntil() });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === 11000) throw new Error("BG_SYNC_BUSY");
    throw new Error("BG_SYNC_UNAVAILABLE");
  }
}

const incrementVersion = { $add: [{ $ifNull: ["$__v", 0] }, 1] };
const held = { $ifNull: ["$reservedQuantity", 0] };

function upsert(row: CatalogRow, company: Types.ObjectId, bgRunId: Types.ObjectId) {
  const { stockQuantity, ...fields } = row;
  const sold = { $ifNull: ["$bgSold", 0] };
  const unsold = { $subtract: [stockQuantity, sold] };
  return {
    updateOne: {
      filter: { company, SKU: fields.SKU, bgProductId: fields.bgProductId, bgVariationId: fields.bgVariationId },
      upsert: true,
      // Incoming strings (including names beginning with "$") must never become expressions.
      update: [
        { $replaceWith: { $mergeObjects: ["$$ROOT", { $literal: { ...fields, company, bgRunId, price: 0 } }] } },
        { $set: {
          stockQuantity: { $max: [held, unsold] }, reservedQuantity: held, bgSold: sold,
          status: { $cond: [
            { $and: [{ $gt: [unsold, 0] }, { $gte: [unsold, held] }] }, "Available", "Unavailable",
          ] },
          createdAt: { $ifNull: ["$createdAt", "$$NOW"] }, updatedAt: "$$NOW", bgSyncAt: "$$NOW",
          __v: incrementVersion,
        } },
      ],
    },
  };
}

async function stage(rows: AsyncIterable<CatalogRow>, id: Types.ObjectId) {
  const seen = new Set<string>();
  const batches: Buffer[] = [];
  let bytes = 0;
  let renewAt = Date.now() + 60_000;
  const batch: CatalogRow[] = [];
  async function flush() {
    // Only validated rows enter this process-local buffer. Never persist credentials or feed URLs.
    const data = await compress(serialize(batch), { level: 1 });
    bytes += data.length;
    if (bytes > maxStagedBytes) throw new Error("BG_CATALOG_LIMIT");
    batches.push(data);
    batch.length = 0;
  }
  for await (const row of rows) {
    if (seen.has(row.SKU)) throw new Error("BG_DUPLICATE_SKU");
    if (seen.size >= 500_000) throw new Error("BG_CATALOG_LIMIT");
    seen.add(row.SKU);
    batch.push(row);
    if (batch.length === 100) await flush();
    if (Date.now() >= renewAt) {
      const owner = await runs.updateOne({ _id: id, status: "RUNNING", leaseUntil: { $gt: new Date() } },
        { $set: { count: seen.size, leaseUntil: leaseUntil() } });
      if (owner.matchedCount !== 1) throw new Error("BG_LEASE_EXPIRED");
      renewAt = Date.now() + 60_000;
    }
  }
  if (!seen.size) throw new Error("BG_EMPTY_SNAPSHOT");
  if (batch.length) await flush();
  return { count: seen.size, batches };
}

@Injectable()
export class CatalogSyncService {
  constructor(private readonly client: BrandsGatewayClient, private readonly feeds: FeedService) {}

  async sync() {
    const source = sources.safeParse(process.env.GULF_CATALOG_SOURCE || "REST");
    const companyId = process.env.GULF_COMPANY_ID ?? "";
    if (!source.success || !/^[0-9a-f]{24}$/i.test(companyId)) throw new Error("BG_INVALID_CONFIGURATION");
    const company = new Types.ObjectId(companyId);
    const run = await startRun(source.data, company);
    try {
      const rows = source.data === "REST" ? this.client.catalog() : this.feeds.read(source.data);
      const { count, batches } = await stage(rows, run._id);
      // No supplier I/O inside the transaction. Publication, retirement and lease release commit together.
      const deadline = performance.now() + 50_000;
      function remaining() {
        const ms = Math.ceil(deadline - performance.now());
        if (ms <= 0) throw new Error("BG_PUBLISH_TIMEOUT");
        return ms;
      }
      await runs.db.transaction(async session => {
        const owner = await runs.updateOne({ _id: run._id, status: "RUNNING", leaseUntil: { $gt: new Date() } },
          { $set: { count, status: "SUCCEEDED" }, $unset: { activeKey: 1, leaseUntil: 1 } }, { session, maxTimeMS: remaining() });
        if (owner.matchedCount !== 1) throw new Error("BG_LEASE_EXPIRED");
        for (const data of batches) {
          const batch: CatalogRow[] = deserialize(await expand(data));
          await products.collection.bulkWrite(batch.map(row => upsert(row, company, run._id)), { session, maxTimeMS: remaining() });
        }
        await products.collection.updateMany({
          company, bgProductId: { $exists: true }, bgRunId: { $ne: run._id }, status: "Available",
        }, [{ $set: { status: "Unavailable", stockQuantity: held, updatedAt: "$$NOW", __v: incrementVersion } }],
        { session, maxTimeMS: remaining() });
        remaining();
      }, { maxCommitTimeMS: 5000 });
      return { id: String(run._id), source: source.data, status: "SUCCEEDED" as const, count };
    } catch (error) {
      const errorCode = failure(error);
      await runs.updateOne({ _id: run._id, status: "RUNNING" }, {
        $set: { status: "FAILED", errorCode }, $unset: { activeKey: 1, leaseUntil: 1 },
      });
      throw new Error(errorCode);
    }
  }
}
