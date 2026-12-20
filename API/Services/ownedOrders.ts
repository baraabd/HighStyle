import { Types, type PipelineStage } from "mongoose";
import Physical = require("../Model/physicalProductModel");
import Digital = require("../Model/digitalProductModel");
import { companyId, type Identity } from "../Security/access";

// Orders predate merchant ownership. Require a live, same-company match for
// every typed line. Never infer ownership from just the first SKU or expose
// the rest of a mixed cart. Call after selective matches and before pagination.
export function ownedOrderStages(context: Identity): PipelineStage[] {
  const company = new Types.ObjectId(companyId(context));
  function lookup(from: string, as: string): PipelineStage.Lookup {
    return { $lookup: {
      from, as, localField: "products.productId", foreignField: "_id",
      pipeline: [{ $match: { company } }, { $project: { _id: 1 } }],
    } };
  }
  return [
    { $match: { "products.0": { $exists: true } } },
    lookup(Physical.collection.name, "ownedPhysical"),
    lookup(Digital.collection.name, "ownedDigital"),
    { $match: { $expr: { $allElementsTrue: [{ $map: {
      input: "$products", as: "line", in: { $or: [
        { $and: [
          { $eq: ["$$line.productType", "PHYSICAL"] },
          { $in: ["$$line.productId", "$ownedPhysical._id"] },
        ] },
        { $and: [
          { $eq: ["$$line.productType", "DIGITAL"] },
          { $in: ["$$line.productId", "$ownedDigital._id"] },
        ] },
      ] },
    } }] } } },
    { $unset: ["ownedPhysical", "ownedDigital"] },
  ];
}
