import type { Types } from "mongoose";
import Order = require("../Model/orderModel");

const minimumBuyers = 20;
const purchaseWindowMs = 365 * 24 * 60 * 60 * 1000;

/** Share of distinct buyers with two or more eligible orders for the same product. */
export async function repurchaseRates(ids: Types.ObjectId[], physical: boolean): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const now = Date.now();
  const products = { $in: ids };
  try {
    const rates = await Order.aggregate<{ _id: Types.ObjectId; percent: number }>([
      { $match: {
        "products.productId": products, customer: { $type: "objectId" },
        paymentLive: true, paymentStatus: "PAID", orderStatus: "COMPLETED",
        inventoryStatus: "COMMITTED", disputedAt: null, refundedAmountMinor: 0,
        inventoryCommittedAt: { $gte: new Date(now - purchaseWindowMs), $lte: new Date(now) },
      } },
      { $unwind: "$products" },
      // Reapply the product scope after unwind: carts may also contain unrelated or free items.
      { $match: {
        "products.productId": products, "products.productType": physical ? "PHYSICAL" : "DIGITAL",
        "products.quantity": { $gt: 0 }, "products.unitAmountMinor": { $gt: 0 },
      } },
      // Two different order IDs establish a repeat purchase. Keep constant space per buyer
      // even when one checkout contains several variants of the same product.
      { $group: {
        _id: { product: "$products.productId", customer: "$customer" },
        first: { $min: "$_id" }, last: { $max: "$_id" },
      } },
      { $group: {
        _id: "$_id.product", buyers: { $sum: 1 },
        repeaters: { $sum: { $cond: [{ $ne: ["$first", "$last"] }, 1, 0] } },
      } },
      { $match: { buyers: { $gte: minimumBuyers } } },
      { $project: { percent: { $round: [{ $divide: [{ $multiply: ["$repeaters", 100] }, "$buyers"] }, 0] } } },
    ], { maxTimeMS: 750, allowDiskUse: false });
    return new Map(rates.map(row => [String(row._id), row.percent]));
  } catch (error) {
    // Omit optional indicators if the server hits its query budget. Never report invented zeroes.
    if (error instanceof Error && "code" in error && (error.code === 50 || error.code === 292)) return new Map();
    throw error;
  }
}
