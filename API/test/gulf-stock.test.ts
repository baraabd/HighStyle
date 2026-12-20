import assert from "node:assert/strict";
import test from "node:test";
import { connection, Types } from "mongoose";
import { BrandsGatewayClient, SupplierShortage } from "../Gulf/catalog/supplier";
import { reserveInventory } from "../Services/inventory";
import Product = require("../Model/physicalProductModel");
import CustomError = require("../Utilities/CustomError");
import { disposableDatabase } from "./helpers/database";

test("Supplier confirmation binds the exact size, colour, barcode and live count to a unique variant", async t => {
  const previous = { ...process.env };
  t.after(() => { process.env = previous; });
  Object.assign(process.env, { BG_VENDOR_IDS: "11", BG_STORE_ID: "23", BG_API_TOKEN: "test-token" });
  const variant = {
    id: 8, sku: "blue-M", regular_price: "10.00", in_stock: true, stock_quantity: 2, barcode: "001123",
    attributes: [{ name: "pa_size", option: "M" }, { name: "Colour", option: "Blue" }],
  };
  const parent = {
    id: 5, sku: "parent", name: "Shirt", type: "variable", vendor: { id: 11 },
    hs_code: "610910", in_stock: true, variations: [variant],
  };
  let response: object = parent;
  t.mock.method(globalThis, "fetch", async () => Response.json(response));
  const sku = { bgVendorId: 11, bgHsCode: "610910", SKU: "BG:blue-M", bgEan: "001123", sizes: ["M"], colors: ["Blue"] };
  const confirm = (expected = sku) => new BrandsGatewayClient().recheck(5, 8, 1, 1000, expected);
  assert.equal(await confirm(), 2);
  for (const change of [{ sizes: ["S"] }, { colors: ["Red"] }, { bgEan: "1123" }]) {
    await assert.rejects(confirm({ ...sku, ...change }), /BG_PRODUCT_CHANGED/);
  }
  response = { ...parent, id: 33 };
  await assert.rejects(confirm(), /BG_PRODUCT_CHANGED/);
  response = { ...parent, stock_status: "outofstock" };
  await assert.rejects(confirm(), SupplierShortage);
  response = { ...parent, variations: [{ ...variant, stock_status: "onbackorder" }] };
  await assert.rejects(confirm(), /BG_OUT_OF_STOCK/);
  response = { ...parent, variations: [variant, { ...variant, sku: "other" }] };
  await assert.rejects(confirm(), /BG_DUPLICATE_VARIATION/);
});

test("Concurrent buyers cannot reserve the same last supplier unit against stale local stock", {
  skip: process.env.RUN_DB_TESTS !== "true", timeout: 30000,
}, async t => {
  t.after(await disposableDatabase());
  const sku = {
    _id: new Types.ObjectId(), company: new Types.ObjectId(), bgRunId: new Types.ObjectId(),
    SKU: "BG:blue-M", bgCostCents: 1000, bgProductId: 5, bgVariationId: 8, bgVendorId: 11,
  };
  const fields = { title: "Shirt", stockQuantity: 10, price: 0, bgSold: 1 };
  await Product.create({ ...fields, ...sku });
  const other = await Product.create({ ...fields, ...sku, _id: new Types.ObjectId(), SKU: "BG:blue-S", bgVariationId: 9 });
  const order = { products: [{ productId: sku._id, productType: "PHYSICAL", quantity: 1 }] };
  const reserve = (identity: typeof sku) => connection.transaction(session =>
    reserveInventory(order, session, { sku: identity, verifiedStock: 2 }));
  await assert.rejects(connection.transaction(session => reserveInventory(order, session)), { statusCode: 409 });
  await assert.rejects(reserve({ ...sku, bgRunId: new Types.ObjectId() }), { statusCode: 409 });
  await assert.rejects(reserve({ ...sku, bgVariationId: 9 }), { statusCode: 409 });
  const attempts = await Promise.allSettled([reserve(sku), reserve(sku)]);
  assert.equal(attempts.filter(result => result.status === "fulfilled").length, 1);
  const reason: unknown = attempts.find(result => result.status === "rejected")?.reason;
  assert.ok(reason instanceof CustomError && reason.statusCode === 409);
  assert.equal((await Product.findById(sku._id).orFail()).reservedQuantity, 1);
  assert.equal((await Product.findById(other._id).orFail()).reservedQuantity, 0);
});
