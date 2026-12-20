import test from "node:test";
import assert from "node:assert/strict";
import { graphql } from "graphql";
import { Types } from "mongoose";
import { buildSchema } from "../app";
import { discoverCatalog, validateFilters } from "../Services/catalogDiscovery";
import Product = require("../Model/physicalProductModel");
import Digital = require("../Model/digitalProductModel");
import { disposableDatabase } from "./helpers/database";

test("discovery validates list, budget and shipping bounds before querying the catalog", async () => {
  for (const filters of [
    { colors: Array(9).fill("red") }, { terms: ["x".repeat(121)] }, { sizes: [" "] },
    { minPrice: 3, maxPrice: 2 }, { deliveryDays: -1 }, { deliveryDays: 366 },
    { maxPrice: 99.999 }, { below: true, minPrice: 50, maxPrice: 50 },
  ]) assert.throws(() => validateFilters(filters), { statusCode: 400 });
  assert.deepEqual(validateFilters({ deliveryDays: 0, maxPrice: 19.99 }), { deliveryDays: 0, maxPrice: 19.99 });
  const item = new Product({ title: "Boot", SKU: "DAYS", company: new Types.ObjectId(), price: 99, stockQuantity: 1, deliveryDays: -1 });
  await assert.rejects(item.validate(), /deliveryDays/);
  item.deliveryDays = null;
  await item.validate();
});

test("discovery ranks the entire public stock before pagination and reports each unmet condition", {
  skip: process.env.RUN_DB_TESTS !== "true", timeout: 45000,
}, async t => {
  t.after(await disposableDatabase());
  const company = new Types.ObjectId(), subcategory = new Types.ObjectId();
  const base = { company, subcategory, title: "Running shoes", colors: ["Blue"], sizes: ["42"], price: 120,
    stockQuantity: 2, rainproof: true, deliveryDays: 3 };
  await Product.insertMany([
    { ...base, SKU: "A", discount: 10 },
    { ...base, SKU: "B", price: 109 },
    { ...base, SKU: "C" },
    { ...base, SKU: "D", deliveryDays: 4, price: 95 },
    { ...base, SKU: "E", deliveryDays: null, price: 90 },
    { ...base, SKU: "F", rainproof: null, price: 100 },
    { ...base, SKU: "G", colors: ["Red"], price: 99 },
    { ...base, SKU: "H", reservedQuantity: 2, price: 1 },
    { ...base, SKU: "I", bgProductId: 315, price: 1 },
    { ...base, SKU: "J", status: "Unavailable", price: 1 },
    { ...base, SKU: "K", title: "Shirt", price: 50 },
  ]);
  const filters = { terms: ["حذاء", "جري"], colors: ["أزرق"], sizes: ["42"], deliveryDays: 3,
    maxPrice: 120, below: true, rainproof: true };
  const request = { kind: "Physical", filters, sort: "priceLow", pagination: { page: 1, limit: 1 } } as const;
  const schema = await buildSchema();
  const result = await graphql({ schema, source: `query($filters:DiscoveryFilters!){
    discoverCatalog(kind:Physical,filters:$filters,sort:priceLow,pagination:{page:1,limit:1}){
      total totalPages hits { missingTerms relaxed repurchaseRate product { ... on PhysicalProduct { SKU deliveryDays rainproof availableQuantity } } }
    }
  }`, variableValues: { filters }, contextValue: {} });
  assert.equal(result.errors, undefined, JSON.stringify(result.errors));
  assert.deepEqual(JSON.parse(JSON.stringify(result.data)), { discoverCatalog: {
    total: 2, totalPages: 2, hits: [{ missingTerms: [], relaxed: [], repurchaseRate: null,
      product: { SKU: "A", deliveryDays: 3, rainproof: true, availableQuantity: 2 } }],
  } });
  const second = await discoverCatalog({ ...request, pagination: { page: 2, limit: 1 } });
  assert.equal(second.hits[0].product.id, String((await Product.findOne({ SKU: "B" }).orFail())._id));
  const alternatives = await discoverCatalog({ ...request, sort: "featured", pagination: { page: 1, limit: 12 },
    filters: { ...filters, deliveryDays: 2 } });
  assert.equal(alternatives.total, 4);
  assert.ok(alternatives.hits.every(hit => hit.relaxed.join() === "deliveryDays"));
  assert.deepEqual(alternatives.hits.map(hit => Reflect.get(hit.product, "deliveryDays")), [3, 3, 4, null]);
  const soldOut = await discoverCatalog({ ...request, filters: { ...filters, excluded: ["blue", "red"] } });
  assert.equal(soldOut.total, 0);
  const color = await discoverCatalog({ ...request, filters: { ...filters, excluded: ["blue"] } });
  assert.deepEqual(color.hits[0].relaxed, ["colors"]);
  const dry = await discoverCatalog({ ...request, filters: { terms: ["shoes"], excluded: ["مقاوم للمطر"] } });
  assert.equal(dry.total, 1);
  assert.equal(Reflect.get(dry.hits[0].product, "SKU"), "F");
  const outside = await discoverCatalog({ ...request, subcategoryId: String(new Types.ObjectId()) });
  assert.equal(outside.total, 0);
  const literal = await discoverCatalog({ ...request, filters: { terms: ["$price", ".*"] } });
  assert.deepEqual(literal.hits[0].missingTerms, ["$price", ".*"]);
  await Digital.collection.insertOne({ title: "Sewing patterns", SKU: "PDF-1", company, fileFormat: "PDF",
    fileSize: "2 MB", status: "Available", price: 12, discount: 0 });
  const digital = await discoverCatalog({ ...request, kind: "Digital", filters: { terms: ["PDF"] } });
  assert.equal(digital.total, 1);
  assert.deepEqual(digital.hits[0].missingTerms, []);
});
