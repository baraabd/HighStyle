import { publishedCjScope } from "../Cj/catalogPolicy";
import type { Model, PipelineStage, Types } from "mongoose";
import { PRODUCT_STATUSES } from "../Domain/commerceContracts";
import CustomError = require("../Utilities/CustomError");
import { pagination } from "../Security/access";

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

function listingOptions(args: CatalogFilter = {}, physical = false) {
  const { page, limit, skip } = pagination(args.pagination?.page ?? 1, args.pagination?.limit ?? 10);
  const query: Match = {};
  if (args.status != null) {
    if (!PRODUCT_STATUSES.some(status => status === args.status)) throw new CustomError("Invalid product status", 400);
    query.status = args.status;
  }
  if (args.search != null) {
    if (typeof args.search !== "string" || args.search.length > 120) throw new CustomError("Search must contain at most 120 characters", 400);
    const term = args.search.trim();
    if (term) {
      const regex = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      query.$or = [{ title: regex }, { SKU: regex }, { tags: regex }];
    }
  }
  if (args.inStock) {
    query.status = "Available";
    if (physical) query.$expr = { $gt: [{ $subtract: ["$stockQuantity", { $ifNull: ["$reservedQuantity", 0] }] }, 0] };
  }
  const key = args.sort || "featured";
  if (!Object.hasOwn(sorts, key)) throw new CustomError("Unsupported catalog sort", 400);
  const sort = sorts[key as keyof typeof sorts];
  return { query, sort, page, limit, skip };
}

async function listCatalog<T>(model: Model<T>, args: CatalogFilter, physical = false,
  verifiedCompany: Types.ObjectId | null = null, publishedOnly = false) {
  const { query, sort, page, limit, skip } = listingOptions(args, physical);
  if (physical) query.bgProductId = { $exists: false };
  if (publishedOnly) query.status = "Available";
  if (physical && publishedOnly) Object.assign(query, publishedCjScope());
  if (verifiedCompany !== null) query.company = verifiedCompany; // server-owned only
  const products: PipelineStage.FacetPipelineStage[] = [{ $sort: sort }, { $skip: skip }, { $limit: limit }];
  if ("_catalogEffectivePrice" in sort) {
    // Only the two price sorts need arithmetic. Keep temporary fields off the count pipeline.
    const multiplier = { $subtract: [1, { $divide: [{ $ifNull: ["$discount", 0] }, 100] }] };
    products.unshift({ $addFields: { _catalogEffectivePrice: { $multiply: ["$price", multiplier] } } });
    products.push({ $unset: "_catalogEffectivePrice" });
  }
  type Page = { products: T[]; count: { total: number }[] };
  const [result] = await model.aggregate<Page>([
    { $match: query },
    { $facet: { products, count: [{ $count: "total" }] } },
  ]);
  const total = result?.count[0]?.total ?? 0;
  return { products: (result?.products ?? []).map(item => model.hydrate(item)), totalPages: Math.ceil(total / limit), currentPage: page, total };
}

export { listCatalog, listingOptions };
