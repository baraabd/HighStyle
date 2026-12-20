import assert from "node:assert/strict";
import test from "node:test";
import { graphql, type GraphQLSchema } from "graphql";
import { Types } from "mongoose";
import { buildSchema } from "../app";
import Category = require("../Model/categoryModel");
import Subcategory = require("../Model/subCategoryModel");
import Physical = require("../Model/physicalProductModel");
import Digital = require("../Model/digitalProductModel");
import Review = require("../Model/reviewModel");
import { listingOptions } from "../Services/catalogListing";
import { disposableDatabase } from "./helpers/database";

async function query(schema: GraphQLSchema, source: string, variableValues?: Record<string, unknown>) {
  const result = await graphql({ schema, source, variableValues, contextValue: {} });
  assert.equal(result.errors, undefined);
  return JSON.parse(JSON.stringify(result.data)) as unknown;
}

test("catalog validates references, USD cents, inclusive price ranges and rating bounds", () => {
  for (const filter of [
    { categoryId: "unknown" }, { subcategoryId: "" }, { minPrice: -1 }, { maxPrice: 1_000_001 },
    { minPrice: 1.001 }, { minPrice: 3, maxPrice: 2.99 }, { maxPrice: Infinity },
    { minRating: 0 }, { minRating: 5.01 }, { minRating: NaN },
  ]) assert.throws(() => listingOptions(filter), { statusCode: 400 });

  const id = new Types.ObjectId();
  const options = listingOptions({ categoryId: id.toHexString(), minPrice: 0, maxPrice: 15.99, minRating: 4.5, onSale: true });
  assert.ok(options.query.category?.equals(id));
  assert.deepEqual(options.query.discount, { $gt: 0 });
  assert.equal(options.min, 0);
  assert.equal(options.max, 1599);
  assert.equal(listingOptions({ onSale: false, minRating: 1 }).query.discount, undefined);
  assert.doesNotThrow(() => listingOptions({ minPrice: 1_000_000, maxPrice: 1_000_000, minRating: 5 }));
});

test("products share rating summaries across aliases with no per-card review reads", async t => {
  const schema = await buildSchema();
  const company = new Types.ObjectId(), id = new Types.ObjectId();
  const rating = { averageRating: 4.5, reviewCount: 2 };
  t.mock.method(Physical, "aggregate", async () => [{
    products: [
      { _id: id, company, _catalogRatings: [rating] },
      { _id: new Types.ObjectId(), company: new Types.ObjectId(), _catalogRatings: [] },
    ],
    count: [{ total: 2 }],
  }]);
  t.mock.method(Physical, "findOne", async () => Physical.hydrate({ _id: id, company }));
  const reviews = t.mock.method(Review, "aggregate", async () => [{ _id: id, ...rating }]);
  assert.deepEqual(await query(schema, "{ physicalProducts { products { averageRating reviewCount } } }"), {
    physicalProducts: { products: [rating, { averageRating: null, reviewCount: 0 }] },
  });
  assert.equal(reviews.mock.callCount(), 0);
  const detail = await query(schema,
    "query($id: ID!) { physicalProduct(id: $id) { averageRating reviewCount again: averageRating } }",
    { id: id.toHexString() });
  assert.deepEqual(detail, { physicalProduct: { ...rating, again: rating.averageRating } });
  assert.equal(reviews.mock.callCount(), 1);
});

test("public catalog filters and counts before pagination, scopes category links and uses checkout rounding", {
  skip: process.env.RUN_DB_TESTS !== "true" && "Requires an isolated replica set", timeout: 30000,
}, async t => {
  t.after(await disposableDatabase());
  const schema = await buildSchema();
  const company = new Types.ObjectId();
  const [shoes, bags, draft, imported, foreign, downloads] = await Category.create([
    { company, name: "Shoes", type: "Physical", image: "shoes.jpg" },
    { company, name: "Bags", type: "Physical" },
    { company, name: "Draft", type: "Physical" },
    { company, name: "Imported", type: "Physical" },
    { company: new Types.ObjectId(), name: "Foreign", type: "Physical" },
    { company, name: "Downloads", type: "Digital" },
  ]);
  const trainers = await Subcategory.create({ company, category_id: shoes._id, name: "Trainers", type: "Physical" });
  const base = { company, category: shoes._id, subcategory: trainers._id, stockQuantity: 1, title: "حذاء", discount: 50 };
  const [first, second, low, held] = await Physical.create([
    { ...base, SKU: "A", price: 10.01 },
    { ...base, SKU: "B", price: 12 },
    { ...base, SKU: "LOW", price: 11 },
    { ...base, SKU: "HELD", price: 11, reservedQuantity: 1 },
    { ...base, SKU: "UNRATED", price: 11 },
    { ...base, SKU: "FULL", price: 5.5, discount: 0 },
    { ...base, SKU: "OTHER-PARENT", price: 11, category: bags._id },
    { ...base, SKU: "DRAFT", price: 11, category: draft._id, status: "Unavailable" },
    { ...base, SKU: "IMPORTED", price: 11, category: imported._id, bgProductId: 7 },
    { ...base, SKU: "WRONG-OWNER", price: 11, category: foreign._id },
    { ...base, SKU: "WRONG-TYPE", price: 11, category: downloads._id },
  ]);
  const file = await Digital.create({
    company, category: downloads._id, SKU: "PDF", title: "Pattern", price: 1.005, discount: 50,
    licenseType: "single_use", fileFormat: "PDF", fileSize: "2 MB", status: "Available",
  });
  const review = (productId: Types.ObjectId, rating: number) => ({
    productId, rating, comment: "Fits well", userId: new Types.ObjectId(),
  });
  await Review.create([
    review(first._id, 4), review(first._id, 5), review(second._id, 5),
    review(low._id, 4), review(held._id, 5), review(file._id, 5),
  ]);

  assert.deepEqual(await query(schema, `{
    physical: catalogCategories(digital: false, pagination: {page: 2, limit: 1}) {
      categories { id name image } total totalPages currentPage
    }
    digital: catalogCategories(digital: true) { categories { id name image } total }
  }`), {
    physical: { categories: [{ id: shoes.id, name: "Shoes", image: "shoes.jpg" }], total: 2, totalPages: 2, currentPage: 2 },
    digital: { categories: [{ id: downloads.id, name: "Downloads", image: null }], total: 1 },
  });

  const products = `query($category: ID!, $page: Int!) {
    physicalProducts(categoryId: $category, search: "حذاء", minPrice: 5.01, maxPrice: 6, minRating: 4.5,
      inStock: true, onSale: true, sort: priceLow, pagination: {page: $page, limit: 1}) {
      total totalPages currentPage products { SKU averageRating reviewCount }
    }
  }`;
  for (const [page, rows] of [
    [1, [{ SKU: "A", averageRating: 4.5, reviewCount: 2 }]],
    [2, [{ SKU: "B", averageRating: 5, reviewCount: 1 }]],
    [3, []],
  ] as const) {
    assert.deepEqual(await query(schema, products, { category: shoes.id, page }), {
      physicalProducts: { total: 2, totalPages: 2, currentPage: page, products: rows },
    });
  }

  assert.deepEqual(await query(schema, `query($sub: ID!, $foreign: ID!, $files: ID!) {
    trainers: physicalProducts(subcategoryId: $sub, onSale: true) { total }
    unrated: physicalProducts(search: "UNRATED") { products { averageRating reviewCount } }
    hidden: physicalProducts(categoryId: $foreign) { total }
    mismatched: physicalProducts(categoryId: $files) { total }
    digitalProducts(categoryId: $files, minPrice: 0.51, maxPrice: 0.51, minRating: 5, onSale: true, inStock: true) {
      total products { SKU averageRating reviewCount }
    }
  }`, { sub: trainers.id, foreign: foreign.id, files: downloads.id }), {
    trainers: { total: 5 },
    unrated: { products: [{ averageRating: null, reviewCount: 0 }] },
    hidden: { total: 0 }, mismatched: { total: 0 },
    digitalProducts: { total: 1, products: [{ SKU: "PDF", averageRating: 5, reviewCount: 1 }] },
  });
});
