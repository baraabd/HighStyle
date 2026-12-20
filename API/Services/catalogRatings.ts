import { Types, type PipelineStage } from "mongoose";
import Review = require("../Model/reviewModel");

export type Rating = { averageRating: number | null; reviewCount: number };
type Group = Rating & { _id: Types.ObjectId };

// The same calculation backs list filters, list cards and individual product reads.
const byProduct: PipelineStage.Group = {
  $group: { _id: "$productId", averageRating: { $avg: "$rating" }, reviewCount: { $sum: 1 } },
};

export function joinRatings(): PipelineStage.Lookup {
  return {
    $lookup: {
      from: Review.collection.name, localField: "_id", foreignField: "productId",
      pipeline: [byProduct], as: "_catalogRatings",
    },
  };
}

export function readRatings(ids: string[]) {
  const productIds = ids.map(id => new Types.ObjectId(id));
  return Review.aggregate<Group>([{ $match: { productId: { $in: productIds } } }, byProduct]);
}
