import { Injectable } from "@nestjs/common";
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

function failure(error: unknown) {
  if (error instanceof Error && /^BG_[A-Z0-9_]+$/.test(error.message)) return error.message;
  if (error instanceof z.ZodError) return "BG_INVALID_RECORD";
  if (error instanceof Error && "code" in error && error.code === 11000) return "BG_SKU_CONFLICT";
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

async function persistBatch(company: Types.ObjectId, id: Types.ObjectId, rows: CatalogRow[], count: number, done: boolean) {
  // A stale worker cannot write through a lease reclaimed by a different instance.
  await runs.db.transaction(async session => {
    const owner = await runs.updateOne({ _id: id, status: "RUNNING", leaseUntil: { $gt: new Date() } },
      done ? { $set: { count, status: "SUCCEEDED" }, $unset: { activeKey: 1, leaseUntil: 1 } }
        : { $set: { count, leaseUntil: leaseUntil() } }, { session });
    if (owner.matchedCount !== 1) throw new Error("BG_LEASE_EXPIRED");
    if (rows.length) {
      await products.collection.bulkWrite(rows.map(row => upsert(row, company, id)), { session });
    }
    // Never purge on a failed or empty download. Retain reserved units for settlement.
    if (done) {
      await products.collection.updateMany({
        company, bgProductId: { $exists: true }, bgRunId: { $ne: id }, status: "Available",
      }, [{ $set: { status: "Unavailable", stockQuantity: held, updatedAt: "$$NOW", __v: incrementVersion } }], { session });
    }
  });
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
    const seen = new Set<string>();
    const batch: CatalogRow[] = [];
    try {
      const rows = source.data === "REST" ? this.client.catalog() : this.feeds.read(source.data);
      for await (const row of rows) {
        if (seen.has(row.SKU)) throw new Error("BG_DUPLICATE_SKU");
        if (seen.size >= 500_000) throw new Error("BG_CATALOG_LIMIT");
        seen.add(row.SKU);
        batch.push(row);
        if (batch.length === 100) {
          await persistBatch(company, run._id, batch, seen.size, false);
          batch.length = 0;
        }
      }
      if (!seen.size) throw new Error("BG_EMPTY_SNAPSHOT");
      await persistBatch(company, run._id, batch, seen.size, true);
      return { id: String(run._id), source: source.data, status: "SUCCEEDED" as const, count: seen.size };
    } catch (error) {
      const errorCode = failure(error);
      await runs.updateOne({ _id: run._id, status: "RUNNING" }, {
        $set: { status: "FAILED", errorCode }, $unset: { activeKey: 1, leaseUntil: 1 },
      });
      throw new Error(errorCode);
    }
  }
}
