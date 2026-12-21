import { publishedCjScope, CJ_COUNTRIES } from "../Cj/catalogPolicy";
import { Types, type PipelineStage } from "mongoose";
import { z } from "zod";
import PhysicalProduct = require("../Model/physicalProductModel");
import DigitalProduct = require("../Model/digitalProductModel");
import CustomError = require("../Utilities/CustomError");
import { objectId } from "../Security/access";
import type { DiscoveryFilters, Relaxation } from "../shared/discovery.js";
import { listingOptions } from "./catalogListing";
import { repurchaseRates } from "./catalogTrust";
import { effectiveCents, rankingStages } from "./discoveryMatching";

export type DiscoveryRequest = {
  kind: "Physical" | "Digital";
  pagination: { page: number; limit: number };
  filters: DiscoveryFilters;
  subcategoryId?: string | null;
  sort?: string | null;
  inStock?: boolean | null;
};

const words = z.array(z.string().trim().min(1).max(120).regex(/^[^\0]+$/));
const price = z.number().min(0).max(1_000_000).multipleOf(0.01);
const schema = z.strictObject({
  cjCountryCode: z.enum(CJ_COUNTRIES),
  terms: words.max(16), colors: words.max(8), sizes: words.max(8), excluded: words.max(8),
  minPrice: price, maxPrice: price, below: z.boolean(),
  deliveryDays: z.int().min(0).max(365), rainproof: z.boolean(),
}).partial();

export function validateFilters(input: DiscoveryFilters) {
  const result = schema.safeParse(Object.fromEntries(Object.entries(input).filter(([, value]) => value != null)));
  if (!result.success) throw new CustomError("Invalid catalog filters", 400);
  const f = result.data;
  if (f.maxPrice != null && ((f.minPrice ?? 0) > f.maxPrice || (f.below && (f.minPrice ?? 0) === f.maxPrice))) {
    throw new CustomError("Invalid catalog price range", 400);
  }
  return f;
}

type Row = { _id: Types.ObjectId; product: Record<string, unknown>; relaxed?: Relaxation[]; missingTerms?: string[] };
type Window = { items: Row[]; count: { total: number }[] };

export async function discoverCatalog(args: DiscoveryRequest) {
  const filters = validateFilters(args.filters);
  const physical = args.kind === "Physical";
  const model = physical ? PhysicalProduct : DigitalProduct;
  const searching = Object.entries(filters).some(([key, value]) => key !== "below" && (!Array.isArray(value) || value.length > 0));
  const { query, sort, page, limit, skip } = listingOptions({
    pagination: args.pagination, sort: args.sort, inStock: searching || args.inStock,
  }, physical);
  const scope = {
    ...query, status: "Available",
    ...(physical && { bgProductId: { $exists: false }, ...publishedCjScope() }),
    ...(filters.cjCountryCode && { cjCountryCode: filters.cjCountryCode }),
    ...(args.subcategoryId != null && { subcategory: new Types.ObjectId(objectId(args.subcategoryId)) }),
  };
  const ranking = rankingStages(filters);
  const order = searching && (!args.sort || args.sort === "featured") ? { _distance: 1, ...sort } as const : sort;
  const pipeline: PipelineStage[] = [
    { $match: scope },
    ...(filters.minPrice != null || filters.maxPrice != null || "_catalogEffectivePrice" in sort
      ? [{ $set: { _catalogEffectivePrice: effectiveCents } }] : []),
    ...ranking,
    { $project: { _catalogEffectivePrice: 1, createdAt: 1, title: 1, _distance: 1, missingTerms: 1, relaxed: 1 } },
    { $sort: order },
    { $facet: {
      count: [{ $count: "total" }],
      items: [
        { $skip: skip }, { $limit: limit },
        { $lookup: { from: model.collection.name, localField: "_id", foreignField: "_id", as: "product" } },
        { $unwind: "$product" },
      ],
    } },
  ];
  const [window] = await model.aggregate<Window>(pipeline, { maxTimeMS: 4000, allowDiskUse: true });
  const total = window.count[0]?.total ?? 0;
  const rates = await repurchaseRates(window.items.map(item => item._id), physical);
  const hits = window.items.map(({ _id, product, relaxed, missingTerms }) => ({
    product: { ...product, id: String(_id), __typename: args.kind + "Product" },
    repurchaseRate: rates.get(String(_id)) ?? null,
    relaxed: relaxed ?? [], missingTerms: missingTerms ?? [],
  }));
  return { hits, currentPage: page, totalPages: Math.ceil(total / limit), total };
}
