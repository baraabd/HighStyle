import test from "node:test";
import assert from "node:assert/strict";
import { graphql } from "graphql";
import { buildSchema } from "../app";
import Order = require("../Model/orderModel");
import Category = require("../Model/categoryModel");
import Product = require("../Model/physicalProductModel");
import { loadFixture } from "./helpers/modules";

const merchant = "111111111111111111111111";
const foreign = "222222222222222222222222";

test("category page reuses a single count for total and pages, including empty windows", async () => {
  let counts = 0;
  let offsets = 0;
  const category = {
    find() {
      return {
        skip(n: number) {
          offsets += n;
          return { limit: async (limit: number) => { assert.equal(limit, 5); return []; } };
        },
      };
    },
    countDocuments: async () => { counts++; return 11; },
  };
  const { Query } = loadFixture<typeof import("../GraphQL/Resolver/categorySubcategoryResolver")>(
    require.resolve("../GraphQL/Resolver/categorySubcategoryResolver"), { "../../Model/categoryModel": category });
  const result = await Query.categories(null, { pagination: { page: 4, limit: 5 } });
  assert.equal(counts, 1);
  assert.equal(offsets, 15);
  assert.equal(result.currentPage, 4);
  assert.equal(result.totalPages, 3);
  assert.equal(result.total, 11);
  assert.equal(result.categories.length, 0);
});

test("sibling products use one category read per request and merchant, ignore missing keys, and never cache across mutations", async () => {
  const calls: string[][] = [];
  const category = {
    find({ _id, company }: { _id: { $in: string[] }; company: string }) {
      calls.push([company, ..._id.$in]);
      if (company === foreign) return [];
      return _id.$in.filter(id => id !== "missing").map(id => ({ _id: id, name: id + calls.length }));
    },
  };
  const { PhysicalProduct, DigitalProduct } = loadFixture<typeof import("../GraphQL/Resolver/fieldResolver")>(
    require.resolve("../GraphQL/Resolver/fieldResolver"), { "../../Model/categoryModel": category });
  const first = {}, second = {};
  const items = await Promise.all([
    PhysicalProduct.category({ company: merchant, category: "a" }, {}, first),
    DigitalProduct.category({ company: merchant, category: "a" }, {}, first),
    PhysicalProduct.category({ company: merchant, category: "b" }, {}, first),
    DigitalProduct.category({ company: merchant, category: "missing" }, {}, first),
    PhysicalProduct.category({ company: merchant, category: null }, {}, first),
    DigitalProduct.category({ company: merchant, category: "a" }, {}, second),
    PhysicalProduct.category({ company: foreign, category: "a" }, {}, first),
  ]);
  assert.deepEqual(calls, [[merchant, "a", "b", "missing"], [merchant, "a"], [foreign, "a"]]);
  assert.deepEqual(items.map(item => item?.name ?? null), ["a1", "a1", "b1", null, null, "a2", null]);
  assert.equal((await DigitalProduct.category({ company: merchant, category: "a" }, {}, first))?.name, "a4");
  assert.equal(calls.length, 4);
});

test("batched children group by parent, preserve row order and keep empty result sets", async () => {
  let reads = 0;
  const subcategory = {
    find({ category_id }: { category_id: { $in: string[] } }) {
      reads++;
      assert.deepEqual([...category_id.$in], ["a", "b", "c"]);
      return [{ category_id: "b", name: "B" }, { category_id: "a", name: "A1" }, { category_id: "a", name: "A2" }];
    },
  };
  const { Category } = loadFixture<typeof import("../GraphQL/Resolver/fieldResolver")>(
    require.resolve("../GraphQL/Resolver/fieldResolver"), { "../../Model/subCategoryModel": subcategory });
  const request = {};
  const groups = await Promise.all(["a", "b", "c"].map(id => Category.subcategories({ company: merchant, id }, {}, request)));
  assert.equal(reads, 1);
  assert.deepEqual(groups.map(items => Array.from(items, item => item.name)), [["A1", "A2"], ["B"], []]);
});

test("media deletion preflight checks all unique ids in the authenticated company with one read", async () => {
  const id = "111111111111111111111111", other = "222222222222222222222222", company = "333333333333333333333333";
  const user = { userId: id, principalType: "staff", user: { _id: id, role: "Admin", company } };
  let reads = 0;
  const media = {
    countDocuments: async (filter: { _id: { $in: string[] }; company: string }) => {
      reads++;
      assert.equal(filter.company, company);
      assert.deepEqual([...filter._id.$in], [id, other]);
      return 1;
    },
  };
  const { authorize } = loadFixture<typeof import("../Security/resolverPolicy")>(
    require.resolve("../Security/resolverPolicy"), { "../Model/mediaModel": media });
  await assert.rejects(authorize("Mutation.deleteImage", { imageIds: [id, id] }, user), { statusCode: 400 });
  await assert.rejects(authorize("Mutation.deleteImage", { imageIds: [id, other] }, user), { statusCode: 404 });
  assert.equal(reads, 1);
});

test("the executable GraphQL schema batches sibling product fields by merchant and request", async t => {
  const schema = await buildSchema();
  const calls: string[] = [];
  t.mock.method(Product, "aggregate", async () => [{
    products: [merchant, merchant, foreign].map((company, n) => ({
      _id: String(n + 4).repeat(24), category: merchant, company, status: "Available",
    })), count: [{ total: 3 }],
  }]);
  t.mock.method(Category, "find", async ({ company, _id }: { company: string; _id: { $in: string[] } }) => {
    calls.push(company);
    assert.deepEqual(_id.$in, [merchant]);
    return company === merchant ? [{ _id: merchant, name: "Shoes" }] : [];
  });
  for (let i = 0; i < 2; i++) {
    const result = await graphql({ schema, source: "{ physicalProducts { products { category { name } } } }", contextValue: {} });
    assert.equal(result.errors, undefined);
    assert.deepEqual(JSON.parse(JSON.stringify(result.data)), {
      physicalProducts: { products: [{ category: { name: "Shoes" } }, { category: { name: "Shoes" } }, { category: null }] },
    });
  }
  assert.deepEqual(calls, [merchant, foreign, merchant, foreign]);
});

test("customer history skips unrequested lines and addresses while retaining aliases and fragments", async t => {
  const schema = await buildSchema();
  const fields: string[] = [];
  t.mock.method(Order, "find", (filter: { customer: string }) => {
    assert.equal(filter.customer, merchant);
    return {
      select(columns: string) { fields.push(columns); return this; },
      sort() { return this; }, limit() { return this; },
      async lean() { return [{ _id: foreign, products: [], shippingAddress: { city: "Riyadh" } }]; },
    };
  });
  const contextValue = { principalType: "customer", userId: merchant, user: { _id: merchant, id: merchant, email: "test@example.invalid" } };
  const query = `query($details:Boolean!){GetMyOrder(customerId:"${merchant}"){id user{id} lines:products @include(if:$details){quantity} shippingAddress @include(if:$details){city}}}`;
  for (const details of [false, true]) {
    const result = await graphql({ schema, source: query, contextValue, variableValues: { details } });
    assert.equal(result.errors, undefined);
    assert.deepEqual(JSON.parse(JSON.stringify(result.data)), {
      GetMyOrder: [{ id: foreign, user: { id: merchant }, ...(details && { lines: [], shippingAddress: { city: "Riyadh" } }) }],
    });
  }
  const fragment = `{GetMyOrder(customerId:"${merchant}"){...D}} fragment D on Order {products{quantity} shippingAddress{city}}`;
  const result = await graphql({ schema, source: fragment, contextValue });
  assert.equal(result.errors, undefined);
  assert.doesNotMatch(fields[0], /products|shippingAddress/);
  assert.match(fields[1], /products shippingAddress/);
  assert.match(fields[2], /products shippingAddress/);
});
