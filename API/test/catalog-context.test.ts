import test from "node:test";
import assert from "node:assert/strict";
import { Types } from "mongoose";
import Product = require("../Model/physicalProductModel");
import { listingOptions, listCatalog } from "../Services/catalogListing";
import { disposableDatabase } from "./helpers/database";

test("public catalog operators are opt-in, bounded and literal", () => {
  const criteria = { search: 'Dress size:"M+" max:30.50 fast:ae', inStock: true };
  const { query, fastest } = listingOptions(criteria, true, true);
  assert.equal(fastest, "AE");
  assert.ok(query.sizes?.test("m+"));
  assert.equal(query.sizes?.test("MMMM"), false);
  assert.equal(query.$or?.[0].title.source, "Dress");
  assert.ok(Array.isArray(query.$expr?.$and));
  const privateView = listingOptions(criteria, true);
  assert.equal(privateView.fastest, undefined);
  assert.equal(privateView.query.sizes, undefined);
  assert.ok(privateView.query.$or?.[0].title.test(criteria.search));
  const digital = listingOptions({ search: 'system:"Windows 11"' }, false, true);
  assert.ok(digital.query.compatibility?.test("windows 11"));
  assert.equal(digital.query.compatibility?.test("Windows 11 Pro"), false);
  assert.throws(() => listingOptions({ search: "X".repeat(121) }, true, true));
});

test("stock, fit and discounted USD cap apply before pagination and missing ETAs sort last",
  { skip: process.env.RUN_DB_TESTS !== "true" }, async t => {
    t.after(await disposableDatabase());
    const previous = process.env.HIGHSTYLE_MAISON_ENABLED;
    process.env.HIGHSTYLE_MAISON_ENABLED = "true";
    t.after(() => {
      if (previous === undefined) delete process.env.HIGHSTYLE_MAISON_ENABLED;
      else process.env.HIGHSTYLE_MAISON_ENABLED = previous;
    });
    const base = {
      title: "Linen", company: new Types.ObjectId(), sizes: ["S", "M"], stockQuantity: 3,
      price: 40, discount: 25, status: "Available" as const,
    };
    await Product.create([
      { ...base, SKU: "UNKNOWN", tags: ["eta:SA:0"] },
      { ...base, SKU: "SLOW", tags: ["eta:SA:10", "eta:AE:1"] },
      { ...base, SKU: "FAST", tags: ["eta:SA:2", "eta:AE:5"] },
      { ...base, SKU: "RESERVED", reservedQuantity: 3, tags: ["eta:SA:1"] },
      { ...base, SKU: "WRONG", sizes: ["XL"] },
      { ...base, SKU: "OVER", price: 40.01 },
      { ...base, SKU: "PRIVATE", status: "Unavailable" },
      { ...base, SKU: "SUPPLIER", bgProductId: 7 },
    ]);
    const results = [];
    for (const page of [1, 2, 3]) {
      const row = await listCatalog(Product, {
        pagination: { page, limit: 1 }, inStock: true, search: 'Linen size:"m" max:30 fast:SA',
      }, true, null, true);
      assert.equal(row.total, 3);
      results.push(row.products[0].SKU);
    }
    assert.deepEqual(results, ["FAST", "SLOW", "UNKNOWN"]);
  });
