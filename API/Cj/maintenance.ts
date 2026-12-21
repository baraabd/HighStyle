import { Types } from "mongoose";
import type { CjClient } from "./client";
import { dueCatalogRefresh } from "./catalog";
import { dueReconciliations } from "./fulfillmentLedger";
import { cjDatabase, digest, enqueueCj } from "./tasks";
import Product = require("../Model/physicalProductModel");

type Renewal = { _id: string; company: string; pid: string; next: Date };
const renewals = () => cjDatabase().collection<Renewal>("cj_subscriptions");
const day = 86_400_000;

async function dueSubscriptions(company: string) {
  const products = await Product.aggregate<{ _id: string }>([
    { $match: { company: new Types.ObjectId(company), cjVid: { $exists: true } } },
    { $group: { _id: "$cjPid" } },
    { $lookup: { from: "cj_subscriptions", let: { pid: "$_id" }, pipeline: [
      { $match: { $expr: { $eq: ["$_id", { $concat: [company + "-", "$$pid"] }] }, next: { $gt: new Date() } } },
    ], as: "renewal" } },
    { $match: { "renewal.0": { $exists: false } } }, { $sort: { _id: 1 } }, { $limit: 100 },
  ], { maxTimeMS: 3000 });
  return products.map(product => product._id);
}

export async function subscribe(client: CjClient, company: string, pids: string[]) {
  if (process.env.CJ_SUBSCRIBE_PRODUCTS !== "true") return;
  const accepted = new Set(await client.subscribe(pids));
  // Renew before day 30. A refused SKU must not starve the next page.
  await renewals().bulkWrite(pids.map(pid => ({
    updateOne: { filter: { _id: company + "-" + pid }, upsert: true,
      update: { $set: { company, pid, next: new Date(Date.now() + (accepted.has(pid) ? 25 * day : day)) } } },
  })));
  if (accepted.size !== pids.length) throw new Error("CJ_SUBSCRIPTION_PARTIAL");
}

// Periodic reads cover lost callbacks. Bound each round even for a large catalog.
export async function scheduleChecks(company: string, now = Date.now()) {
  const minute = Math.floor(now / 60_000);
  for (const orderId of await dueReconciliations(12)) {
    await enqueueCj({ kind: "reconcile", key: orderId + "-" + minute, payload: { orderId } });
  }
  for (const pid of await dueCatalogRefresh(company, 12)) {
    await enqueueCj({ kind: "refresh", key: pid + "-" + Math.floor(minute / 5), payload: { pid } });
  }
  if (process.env.CJ_SUBSCRIBE_PRODUCTS === "true") {
    const pids = await dueSubscriptions(company);
    if (pids.length) await enqueueCj({ kind: "subscribe", key: digest(JSON.stringify(pids)) + "-" + Math.floor(minute / 60), payload: { pids } });
  }
}
