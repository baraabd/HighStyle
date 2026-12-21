import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import resolver = require("../GraphQL/Resolver/cartResolver");
import Cart = require("../Model/cartModel");
import Product = require("../Model/physicalProductModel");
import { priceCart } from "../Services/catalogPricing";
import { disposableDatabase } from "./helpers/database";

test("CJ cart refreshes quoted prices without writes and remains removable when multiple products expire", {
  skip: process.env.RUN_DB_TESTS !== "true", timeout: 45_000,
}, async t => {
  t.after(await disposableDatabase());
  const env = process.env;
  const company = new Types.ObjectId();
  process.env = { ...env, CJ_ENABLED: "true", CJ_COMPANY_ID: String(company) };
  t.after(() => { process.env = env; });
  const userId = String(new Types.ObjectId());
  const customer = { userId, principalType: "customer", user: { _id: userId } };
  const items = await Product.create(["One", "Two", "Local"].map((title, index) => ({
    title, company, SKU: "Cart-" + title, price: 2.55, stockQuantity: 4,
    ...(index < 2 && { cjVid: title, cjCountryCode: "PL" as const, cjSyncedAt: new Date() }),
  })));
  const products = items.map(item => ({ ProductID: String(item._id), quantity: 1 }));
  const { Mutation, Query } = resolver;
  const cart = await Mutation.createCart(null, { input: { userId, products } }, customer);
  const read = () => Query.getCart(null, { userId }, customer);
  const [first, second, local] = cart.products.map(item => ({
    cartId: String(cart._id), productId: String(item._id),
  }));
  await Product.updateOne({ _id: items[0]._id }, { $set: { price: 3.65 } });
  const quote = await read();
  assert.equal(quote?.totalAmount, 8.75);
  assert.equal(quote.products[0].price, 3.65);
  assert.equal(String(quote.products[0]._id), first.productId);
  const stored = await Cart.findById(cart._id).orFail();
  assert.equal(stored.totalAmount, 7.65);
  assert.equal(stored.__v, cart.__v);

  await Product.updateMany({ company, cjVid: { $exists: true } }, { $set: { cjSyncedAt: new Date(0) } });
  const stale = await read();
  assert.equal(stale?.products.length, 3);
  await assert.rejects(priceCart(stale.products, { includePurchaseFields: true }), /unavailable/);
  await assert.rejects(Mutation.updateCart(null, { ...local, newQuantity: 2 }, customer), /unavailable/);
  const other = String(new Types.ObjectId());
  await assert.rejects(Mutation.deleteCart(null, first, { ...customer, userId: other, user: { _id: other } }), { statusCode: 403 });
  const reduced = await Mutation.deleteCart(null, first, customer);
  assert.equal(reduced.totalAmount, 5.1);
  assert.equal(reduced.products.length, 2);
  await assert.rejects(priceCart(reduced.products, { includePurchaseFields: true }), /unavailable/);
  process.env.CJ_ENABLED = "false";
  await Product.updateOne({ _id: items[2]._id }, { $set: { price: 9.99 } });
  const remaining = await Mutation.saveCartItem(null, second, customer);
  assert.equal(remaining.totalAmount, 9.99);
  assert.equal(remaining.savedProducts.length, 1);
  assert.equal(String(remaining.products[0]._id), local.productId);
  await assert.rejects(Mutation.restoreCartItem(null, second, customer), /unavailable/);
  assert.equal((await read())?.totalAmount, 9.99);
});
