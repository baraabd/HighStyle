import type { Model, PipelineStage, Types } from "mongoose";
import { PRODUCT_STATUSES } from "../Domain/commerceContracts";
import CustomError = require("../Utilities/CustomError");
import { pagination } from "../Security/access";
import { estimatePattern, parseDiscovery, searchLimit } from "../shared/catalogDiscovery.js";

export type CatalogFilter = {
  status?: string | null;
  sort?: string | null;
  inStock?: boolean | null;
  search?: string | null;
  pagination?: { page?: number | null; limit?: number | null } | null;
};
type Match = {
  status?: string;
  $or?: [{ title: RegExp }, { SKU: RegExp }, { tags: RegExp }];
  sizes?: RegExp;
  compatibility?: RegExp;
  $expr?: Record<string, unknown>;
  bgProductId?: { $exists: boolean };
  company?: Types.ObjectId;
};
const sorts = {
    featured: { createdAt: -1, _id: 1 },
    priceLow: { _catalogEffectivePrice: 1, _id: 1 },
    priceHigh: { _catalogEffectivePrice: -1, _id: 1 },
    name: { title: 1, _id: 1 },
} as const;

function literal(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Mirror the two half-up rounding steps used for the USD catalog at checkout.
const cents = { $floor: { $add: [0.5, { $multiply: [{ $add: ["$price", Number.EPSILON] }, 100] }] } };
const percentage = { $subtract: [100, { $ifNull: ["$discount", 0] }] };
const finalCents = { $floor: { $add: [0.5, { $divide: [{ $multiply: [cents, percentage] }, 100] }] } };

function deliveryRank(region: string) {
  const match = { $regexMatch: { input: { $ifNull: ["$$tag", ""] }, regex: estimatePattern(region) } };
  const tags = { $filter: { input: { $ifNull: ["$tags", []] }, as: "tag", cond: match, limit: 1 } };
  const tag = { $ifNull: [{ $arrayElemAt: [tags, 0] }, ""] };
  const value = { $arrayElemAt: [{ $split: [tag, ":"] }, 2] };
  return { $convert: { input: value, to: "int", onError: 91, onNull: 91 } };
}

function listingOptions(args: CatalogFilter = {}, physical = false, publicCatalog = false) {
  const { page, limit, skip } = pagination(args.pagination?.page ?? 1, args.pagination?.limit ?? 10);
  const query: Match = {};
  if (args.status != null) {
    if (!PRODUCT_STATUSES.some(status => status === args.status)) throw new CustomError("Invalid product status", 400);
    query.status = args.status;
  }
  const search = args.search ?? "";
  if (typeof search !== "string" || search.length > searchLimit) {
    throw new CustomError("Search must contain at most 120 characters", 400);
  }
  const filters = publicCatalog ? parseDiscovery(search, physical) : null;
  const term = filters?.phrase ?? search.trim();
  if (term) {
    const regex = new RegExp(literal(term), "i");
    query.$or = [{ title: regex }, { SKU: regex }, { tags: regex }];
  }
  if (filters?.fit) {
    query[physical ? "sizes" : "compatibility"] = new RegExp("^" + literal(filters.fit) + "$", "i");
  }
  if (args.inStock) {
    query.status = "Available";
    if (physical) query.$expr = { $gt: [{ $subtract: ["$stockQuantity", { $ifNull: ["$reservedQuantity", 0] }] }, 0] };
  }
  if (filters?.budget) {
    const under = { $lte: [finalCents, Math.round(Number(filters.budget) * 100)] };
    query.$expr = query.$expr ? { $and: [query.$expr, under] } : under;
  }
  const key = args.sort || "featured";
  if (!Object.hasOwn(sorts, key)) throw new CustomError("Unsupported catalog sort", 400);
  const sort = sorts[key as keyof typeof sorts];
  return { query, sort, page, limit, skip, fastest: filters?.fastest };
}

async function listCatalog<T>(model: Model<T>, args: CatalogFilter, physical = false,
  verifiedCompany: Types.ObjectId | null = null, publishedOnly = false) {
  const discover = publishedOnly && process.env.HIGHSTYLE_MAISON_ENABLED === "true";
  const { query, sort, page, limit, skip, fastest } = listingOptions(args, physical, discover);
  if (physical) query.bgProductId = { $exists: false };
  if (publishedOnly) query.status = "Available";
  if (verifiedCompany !== null) query.company = verifiedCompany; // server-owned only
  const products: PipelineStage.FacetPipelineStage[] = [];
  if (fastest) {
    products.push({ $addFields: { _eta: deliveryRank(fastest) } },
      { $sort: { _eta: 1, _id: 1 } }, { $unset: "_eta" });
  } else if ("_catalogEffectivePrice" in sort) {
    products.push({ $addFields: { _catalogEffectivePrice: finalCents } },
      { $sort: sort }, { $unset: "_catalogEffectivePrice" });
  } else {
    products.push({ $sort: sort });
  }
  products.push({ $skip: skip }, { $limit: limit });
  type Page = { products: T[]; count: { total: number }[] };
  const [result] = await model.aggregate<Page>([
    { $match: query },
    { $facet: { products, count: [{ $count: "total" }] } },
  ]);
  const total = result?.count[0]?.total ?? 0;
  return { products: (result?.products ?? []).map(item => model.hydrate(item)), totalPages: Math.ceil(total / limit), currentPage: page, total };
}

export { listCatalog, listingOptions };
