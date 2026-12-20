import type { Request, Response } from "express";
import { Types } from "mongoose";
import Review = require("../Model/reviewModel");
import Order = require("../Model/orderModel");
import Physical = require("../Model/physicalProductModel");
import Digital = require("../Model/digitalProductModel");
import { objectId } from "../Security/access";
import { createAttemptLimiter } from "../Security/http";
import { buyerFeedback, cohortMinimum, sampleLimit } from "../shared/buyerFeedback.js";

const limit = createAttemptLimiter({ limit: 180, windowMs: 60_000 });
type FeedbackRow = { rating: number; comment: string; sizes: string[] };

export async function publishedFeedback(id: string) {
  const productId = new Types.ObjectId(objectId(id, "Product"));
  const filter = { _id: productId, status: "Available" };
  const published = await Physical.exists({ ...filter, bgProductId: { $exists: false } }) ?? await Digital.exists(filter);
  if (!published) return null;

  // Bound the input before the join, deduplicate reviewers and require payment
  // before the review date. Keep refunded purchases to avoid positive bias.
  const rows = await Review.aggregate<FeedbackRow>([
    { $match: { productId } },
    { $sort: { createdAt: -1 } },
    { $limit: sampleLimit },
    { $group: { _id: "$userId", ratedAt: { $first: "$createdAt" },
      rating: { $first: "$rating" }, comment: { $first: "$comment" } } },
    { $lookup: {
      from: Order.collection.name, localField: "_id", foreignField: "customer",
      let: { reviewed: "$ratedAt" },
      pipeline: [
        { $match: { "products.productId": productId, inventoryStatus: "COMMITTED",
          inventoryCommittedAt: { $type: "date" }, $expr: { $lte: ["$inventoryCommittedAt", "$$reviewed"] },
          paymentStatus: { $in: ["PAID", "PARTIALLY_REFUNDED", "REFUNDED"] } } },
        { $sort: { createdAt: -1 } },
        { $limit: 1 },
        { $unwind: "$products" },
        { $match: { "products.productId": productId } },
        { $project: { _id: 0, size: "$products.size" } },
      ],
      as: "items",
    } },
    { $match: { "items.0": { $exists: true } } },
    { $project: { _id: 0, rating: 1, comment: 1, sizes: "$items.size" } },
  ]).option({ maxTimeMS: 2000 });

  const summary = buyerFeedback(rows.map(({ sizes, ...review }) => ({
    ...review, size: sizes?.length === 1 ? sizes[0] : null,
  })));
  return summary.count >= cohortMinimum ? summary : null;
}

export async function buyerInsights(req: Request<{ id: string }>, res: Response) {
  limit(req.ip ?? "unknown");
  const report = await publishedFeedback(req.params.id);
  res.setHeader("Cache-Control", "public, max-age=60");
  res.json(report);
}
