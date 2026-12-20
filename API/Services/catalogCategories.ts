import type { PipelineStage } from "mongoose";
import Category = require("../Model/categoryModel");
import Subcategory = require("../Model/subCategoryModel");
import PhysicalProduct = require("../Model/physicalProductModel");
import DigitalProduct = require("../Model/digitalProductModel");
import { pagination } from "../Security/access";

export type CatalogPage = { pagination?: { page?: number | null; limit?: number | null } | null };
export type CategoryRequest = CatalogPage & { digital: boolean };
type CategoryCard = { id: string; name: string; image?: string };

export function publishedProducts(physical: boolean) {
  return { status: "Available", ...(physical && { bgProductId: { $exists: false } }) };
}

// A stored reference alone does not establish that the product and the
// category share an owner. Check the parent link of each subcategory too.
export function matchCategory(field: "category" | "subcategory", physical: boolean): PipelineStage[] {
  const sub = field === "subcategory";
  const checks = [{ $eq: ["$company", "$$owner"] }];
  if (sub) checks.push({ $eq: ["$category_id", "$$parent"] });
  return [
    { $lookup: {
      from: (sub ? Subcategory : Category).collection.name,
      localField: field, foreignField: "_id", as: "_catalogLink",
      let: { owner: "$company", parent: "$category" },
      pipeline: [
        { $match: { type: physical ? "Physical" : "Digital", $expr: { $and: checks } } },
        { $project: { _id: 1 } },
      ],
    } },
    { $match: { "_catalogLink.0": { $exists: true } } },
    { $unset: "_catalogLink" },
  ];
}

export async function listCatalogCategories({ digital, pagination: args }: CategoryRequest) {
  const { page, limit, skip } = pagination(args?.page ?? 1, args?.limit ?? 10);
  type Page = { categories: CategoryCard[]; count: { total: number }[] };
  const [result] = await Category.aggregate<Page>([
    { $match: { type: digital ? "Digital" : "Physical" } },
    { $sort: { name: 1, _id: 1 } },
    { $lookup: {
      from: (digital ? DigitalProduct : PhysicalProduct).collection.name,
      localField: "_id", foreignField: "category", as: "_visible",
      let: { owner: "$company" },
      pipeline: [
        { $match: { ...publishedProducts(!digital), $expr: { $eq: ["$company", "$$owner"] } } },
        { $limit: 1 },
        { $project: { _id: 1 } },
      ],
    } },
    { $match: { "_visible.0": { $exists: true } } },
    { $facet: {
      categories: [
        { $skip: skip }, { $limit: limit },
        { $project: { _id: 0, id: { $toString: "$_id" }, name: 1, image: 1 } },
      ],
      count: [{ $count: "total" }],
    } },
  ]);
  const total = result?.count[0]?.total ?? 0;
  return { categories: result?.categories ?? [], totalPages: Math.ceil(total / limit), currentPage: page, total };
}
