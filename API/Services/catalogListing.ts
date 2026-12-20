import { type Model, type PipelineStage, Types } from "mongoose";
import { PRODUCT_STATUSES } from "../Domain/commerceContracts";
import CustomError = require("../Utilities/CustomError");
import { objectId, pagination } from "../Security/access";
import { discountedMinor } from "../shared/catalogMoney.js";
import { matchCategory, publishedProducts, type CatalogPage } from "./catalogCategories";
import { joinRatings, type Rating } from "./catalogRatings";

export type CatalogFilter = CatalogPage & {
  status?: string | null;
  sort?: string | null;
  inStock?: boolean | null;
  search?: string | null;
  categoryId?: string | null;
  subcategoryId?: string | null;
  minPrice?: number | null;
  maxPrice?: number | null;
  minRating?: number | null;
  onSale?: boolean | null;
};
type Match = {
  status?: string;
  $or?: [{ title: RegExp }, { SKU: RegExp }, { tags: RegExp }];
  $expr?: Record<string, unknown>;
  bgProductId?: { $exists: boolean };
  company?: Types.ObjectId;
  category?: Types.ObjectId;
  subcategory?: Types.ObjectId;
  discount?: { $gt: number };
};
const sorts = {
    featured: { createdAt: -1, _id: 1 },
    priceLow: { _catalogEffectivePrice: 1, _id: 1 },
    priceHigh: { _catalogEffectivePrice: -1, _id: 1 },
    name: { title: 1, _id: 1 },
} as const;

function bound(value: number | null | undefined) {
  if (value == null) return;
  const cents = discountedMinor(value);
  if (cents === null || cents / 100 !== value) {
    throw new CustomError("Price must be between 0 and 1,000,000 USD with at most two decimal places", 400);
  }
  return cents;
}

// Match discountedMinor, including the list-price rounding step. Mongo's
// $round uses ties-to-even, whereas our non-negative USD amounts round up.
function priceStage(): PipelineStage.AddFields {
  const cents = { $floor: { $add: [{ $multiply: [{ $add: ["$price", Number.EPSILON] }, 100] }, 0.5] } };
  const percentage = { $subtract: [100, { $ifNull: ["$discount", 0] }] };
  const discounted = { $divide: [{ $multiply: [cents, percentage] }, 100] };
  return { $addFields: { _catalogEffectivePrice: { $floor: { $add: [discounted, 0.5] } } } };
}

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
  if (args.categoryId != null) query.category = new Types.ObjectId(objectId(args.categoryId, "Category"));
  if (args.subcategoryId != null) query.subcategory = new Types.ObjectId(objectId(args.subcategoryId, "Subcategory"));
  if (args.onSale) query.discount = { $gt: 0 };
  const min = bound(args.minPrice), max = bound(args.maxPrice);
  if (min != null && max != null && min > max) throw new CustomError("Minimum price exceeds maximum price", 400);
  if (args.minRating != null && (!Number.isFinite(args.minRating) || args.minRating < 1 || args.minRating > 5)) {
    throw new CustomError("Minimum rating must be between 1 and 5", 400);
  }
  const key = args.sort || "featured";
  if (!Object.hasOwn(sorts, key)) throw new CustomError("Unsupported catalog sort", 400);
  const sort = sorts[key as keyof typeof sorts];
  return { query, sort, page, limit, skip, min, max };
}

async function listCatalog<T>(model: Model<T>, args: CatalogFilter, physical = false,
  verifiedCompany: Types.ObjectId | null = null, publishedOnly = false) {
  const { query, sort, page, limit, skip, min, max } = listingOptions(args, physical);
  if (publishedOnly) Object.assign(query, publishedProducts(physical));
  else if (physical) query.bgProductId = { $exists: false };
  if (verifiedCompany !== null) query.company = verifiedCompany; // server-owned only

  const pipeline: PipelineStage[] = [{ $match: query }];
  if (query.category || query.subcategory) pipeline.push(...matchCategory("category", physical));
  if (query.subcategory) pipeline.push(...matchCategory("subcategory", physical));
  const priceFilter = min != null || max != null;
  if (priceFilter) {
    const range = { ...(min != null && { $gte: min }), ...(max != null && { $lte: max }) };
    pipeline.push(priceStage(), { $match: { _catalogEffectivePrice: range } });
  }
  if (args.minRating != null) {
    pipeline.push(joinRatings(), { $match: { "_catalogRatings.averageRating": { $gte: args.minRating } } });
  }

  // Keep sort-only calculations off the count pipeline. Without a rating
  // filter only the returned page needs a review lookup, even across tenants.
  const products: PipelineStage.FacetPipelineStage[] = [];
  const priceSort = "_catalogEffectivePrice" in sort;
  if (priceSort && !priceFilter) products.push(priceStage());
  products.push({ $sort: sort }, { $skip: skip }, { $limit: limit });
  if (priceFilter || priceSort) products.push({ $unset: "_catalogEffectivePrice" });
  if (publishedOnly && args.minRating == null) products.push(joinRatings());
  pipeline.push({ $facet: { products, count: [{ $count: "total" }] } });

  type Page = { products: (T & { _catalogRatings?: Rating[] })[]; count: { total: number }[] };
  const [result] = await model.aggregate<Page>(pipeline);
  const total = result?.count[0]?.total ?? 0;
  const rows = (result?.products ?? []).map(({ _catalogRatings, ...item }) => {
    const product = model.hydrate(item);
    if (_catalogRatings) product.$locals.catalogRating = _catalogRatings[0] ?? { averageRating: null, reviewCount: 0 };
    return product;
  });
  return { products: rows, totalPages: Math.ceil(total / limit), currentPage: page, total };
}

export { listCatalog, listingOptions };
