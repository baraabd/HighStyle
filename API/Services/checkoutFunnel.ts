import type { PipelineStage } from "mongoose";
import Order = require("../Model/orderModel");
import { companyId, type Identity } from "../Security/access";
import { funnelWindows, minimumAttempts, minimumCustomers, rankBottlenecks, type FunnelSample } from "../Domain/checkoutFunnel";
import { ownedOrderStages } from "./ownedOrders";

const country = { $toUpper: { $trim: { input: { $ifNull: ["$shippingAddress.country", ""] } } } };
const postal = { $toUpper: { $replaceAll: {
  input: { $replaceAll: { input: { $ifNull: ["$shippingAddress.postalCode", ""] }, find: " ", replacement: "" } },
  find: "-", replacement: "",
} } };

// Free-form addresses and postal strings must never be copied into an alert.
// Keep leading zeroes, qualify the postal code by country, and suppress
// countries entered as free text rather than guessing a country mapping.
const postalSegment = { $cond: [
  { $and: [
    { $regexMatch: { input: country, regex: "^[A-Z]{2}$" } },
    { $regexMatch: { input: postal, regex: "^(?=[A-Z0-9]{3,10}$)[A-Z]*[0-9][A-Z0-9]*$" } },
  ] },
  { $concat: [country, " · ", postal] },
  null,
] };

function samples(context: Identity, now: Date): PipelineStage[] {
  const { start, split, end } = funnelWindows(now);
  return [
    { $match: {
      inventoryReservedAt: { $gte: start, $lt: end },
      customer: { $type: "objectId" },
      paymentStatus: { $in: ["PAID", "PARTIALLY_REFUNDED", "REFUNDED", "FAILED"] },
    } },
    { $project: {
      customer: 1, "products.productId": 1, "products.productType": 1,
      "shippingAddress.country": 1, "shippingAddress.postalCode": 1,
      current: { $gte: ["$inventoryReservedAt", split] },
      // The original cart workflow always opens Stripe and predates the provider field.
      provider: { $ifNull: ["$paymentProvider", "STRIPE"] },
      linked: { $ne: [{ $ifNull: ["$checkoutSessionId", ""] }, ""] },
      failed: { $eq: ["$paymentStatus", "FAILED"] },
    } },
    ...ownedOrderStages(context),
    // One reservation per order, regardless of lines, retries or webhook replays.
    // A refund implies that payment succeeded. Pending holds never count as exits.
    { $project: {
      customer: 1, current: 1,
      steps: { $cond: [
        { $and: ["$failed", { $not: ["$linked"] }] },
        [{ step: "SETUP", exit: 1 }],
        [{ step: "SETUP", exit: 0 }, { step: "PAYMENT", exit: { $cond: ["$failed", 1, 0] } }],
      ] },
      segments: [
        { dimension: "ALL", segment: "ALL" },
        { dimension: "GATEWAY", segment: { $cond: [{ $in: ["$provider", ["STRIPE", "TAP"]] }, "$provider", null] } },
        { dimension: "POSTAL", segment: postalSegment },
      ],
    } },
    { $unwind: "$steps" },
    { $unwind: "$segments" },
    { $match: { "segments.segment": { $ne: null } } },
    // Count distinct customers without materialising a potentially unbounded set.
    { $group: {
      _id: { step: "$steps.step", cohort: "$segments", current: "$current", customer: "$customer" },
      attempts: { $sum: 1 }, exits: { $sum: "$steps.exit" },
    } },
    { $group: {
      _id: { step: "$_id.step", cohort: "$_id.cohort" },
      customers: { $sum: { $cond: ["$_id.current", 1, 0] } },
      attempts: { $sum: { $cond: ["$_id.current", "$attempts", 0] } },
      exits: { $sum: { $cond: ["$_id.current", "$exits", 0] } },
      previousCustomers: { $sum: { $cond: ["$_id.current", 0, 1] } },
      previousAttempts: { $sum: { $cond: ["$_id.current", 0, "$attempts"] } },
      previousExits: { $sum: { $cond: ["$_id.current", 0, "$exits"] } },
    } },
    { $match: {
      customers: { $gte: minimumCustomers }, previousCustomers: { $gte: minimumCustomers },
      attempts: { $gte: minimumAttempts }, previousAttempts: { $gte: minimumAttempts },
    } },
    { $project: {
      _id: 0, step: "$_id.step", dimension: "$_id.cohort.dimension", segment: "$_id.cohort.segment",
      attempts: 1, exits: 1, previousAttempts: 1, previousExits: 1,
    } },
  ];
}

// Concurrent dashboard reads in the same process can share the database scan.
// Never retain a rejected operation, or share results between companies.
const reads = new Map<string, Promise<FunnelSample[]>>();

export async function checkoutBottlenecks(context: Identity) {
  const company = companyId(context);
  const pending = reads.get(company);
  if (pending) return pending;
  const query = Order.aggregate<FunnelSample>(samples(context, new Date()))
    .allowDiskUse(true).option({ maxTimeMS: 8000 }).exec()
    .then(rankBottlenecks).finally(() => reads.delete(company));
  reads.set(company, query);
  return query;
}
