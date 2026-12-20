import test from "node:test";
import assert from "node:assert/strict";
import { Types } from "mongoose";
import { graphql } from "graphql";
import { acceptsVariant, exchangePolicy, returnDeadline } from "../Domain/exchange";
import { requestInstantExchange, exchangeOptions } from "../Services/exchange";
import Order = require("../Model/orderModel");
import Customer = require("../Model/customerModel");
import Product = require("../Model/physicalProductModel");
import { disposableDatabase } from "./helpers/database";

const now = new Date("2026-03-08T15:00:00Z");
const purchase = {
  orderStatus: "DELIVERED" as const, paymentStatus: "PAID" as const, paymentIntentId: "pi_exchange",
  amountMinor: 2300, inventoryStatus: "COMMITTED" as const, refundedAmountMinor: 0,
  deliveredAt: new Date("2026-03-01T15:00:00Z"),
  shippingAddress: { street: "1 Test", city: "London", country: "GB", state: "London", postalCode: "E1" },
};
const line = { productType: "PHYSICAL" as const, unitAmountMinor: 2300, quantity: 1, size: "M", color: "red" };
const catalog = {
  status: "Available" as const, stockQuantity: 3, reservedQuantity: 2,
  sizes: ["S", "M", "L"], colors: ["red", "blue"], tags: [],
};

test("instant exchange accepts a real size or color change, including one-dimensional products", () => {
  const offer = exchangePolicy(purchase, line, catalog, now);
  assert.equal(offer.eligible, true);
  assert.equal(acceptsVariant(offer, line, { size: "L", color: "red" }), true);
  assert.equal(acceptsVariant(offer, line, { size: "M", color: "blue" }), true);
  assert.equal(acceptsVariant(offer, line, line), false);
  assert.equal(acceptsVariant(offer, line, { size: "XL", color: "red" }), false);
  assert.equal(acceptsVariant(offer, line, { size: "S", color: "" }), false);
  const sizeOnly = exchangePolicy(purchase, line, { ...catalog, colors: [] }, now);
  assert.equal(acceptsVariant(sizeOnly, { ...line, color: "" }, { size: "L", color: "" }), true);
  assert.equal(acceptsVariant(sizeOnly, { ...line, color: "" }, { size: "L", color: "blue" }), false);
});

test("eligibility fails closed at the exact return deadline and for unsettled, disputed or excluded items", () => {
  const deadline = returnDeadline(purchase.deliveredAt);
  assert.equal(exchangePolicy(purchase, line, catalog, new Date(+deadline - 1)).eligible, true);
  assert.equal(exchangePolicy(purchase, line, catalog, deadline).reason, "EXPIRED");
  for (const change of [
    { paymentStatus: "CASH_ON_DELIVERY" }, { disputedAt: now }, { refundedAmountMinor: 1 },
    { paymentIntentId: "" }, { inventoryStatus: "RESERVED" }, { exchange: {} }, { bgOrderId: 123 },
    { deliveredAt: new Date(+now + 1) }, { orderStatus: "SHIPPED" }, { shippingAddress: {} },
  ]) assert.equal(exchangePolicy({ ...purchase, ...change }, line, catalog, now).eligible, false);
  for (const excluded of [
    { bgProductId: 1 }, { tags: ["Final-Sale"] }, { tags: ["consumable"] }, { status: "Unavailable" },
    { stockQuantity: 2 }, { sizes: ["M"], colors: ["red"] },
  ]) assert.equal(exchangePolicy(purchase, line, { ...catalog, ...excluded }, now).eligible, false);
  assert.equal(exchangePolicy(purchase, { ...line, productType: "DIGITAL" }, catalog, now).eligible, false);
  assert.equal(exchangePolicy(purchase, line, undefined, now).eligible, false);
});

test("invalid or unconfirmed exchange requests fail before opening a database session", async () => {
  const customer = new Types.ObjectId().toString();
  const input = { orderId: new Types.ObjectId().toString(), lineIndex: 0, size: "S", unused: true, tags: true, packaging: true };
  for (const change of [{ unused: false }, { tags: false }, { packaging: false }, { lineIndex: -1 }, { amountMinor: 50 }]) {
    await assert.rejects(requestInstantExchange(customer, { ...input, ...change }), { statusCode: 400 });
  }
});

test("the return and immediate replacement commit once, respect holds and use isolated staff receipt", {
  skip: process.env.RUN_DB_TESTS !== "true" && "Requires an isolated replica set",
}, async t => {
  const { buildSchema } = await import("../app.js");
  const schema = await buildSchema();
  t.after(await disposableDatabase());
  const account = await Customer.create({
    firstname: "Test", lastname: "Exchange", email: "exchange@example.invalid", password: "unused-test-hash",
  });
  const customer = String(account._id);
  const stranger = new Types.ObjectId().toString();
  const product = await Product.create({ ...catalog, company: new Types.ObjectId(), title: "Test", SKU: "TEST", price: 23 });
  const original = await Order.create({
    ...purchase, customer, deliveredAt: new Date(), products: [{ ...line, productId: product._id }],
  });
  const input = {
    orderId: String(original._id), lineIndex: 0, size: "S", color: "blue",
    unused: true, tags: true, packaging: true,
  };
  await assert.rejects(exchangeOptions(stranger, input.orderId), { statusCode: 404 });
  await assert.rejects(requestInstantExchange(stranger, input), { statusCode: 404 });
  await assert.rejects(requestInstantExchange(customer, { ...input, size: "XL" }), { statusCode: 400 });
  assert.equal((await exchangeOptions(customer, input.orderId))[0].eligible, true);
  const contextValue = { userId: customer, principalType: "customer", user: { _id: customer } };
  const submit = () => graphql({
    schema, contextValue, variableValues: { input },
    source: "mutation($input:InstantExchangeInput!){requestInstantExchange(input:$input){replacementOrderId returnStatus}}",
  });
  const [first, retry] = await Promise.all([submit(), submit()]);
  assert.equal(first.errors, undefined);
  assert.equal(retry.errors, undefined);
  assert.deepEqual(first.data, retry.data);
  assert.equal(await Order.countDocuments(), 2);
  const replacement = await Order.findOne({ "exchange.originalOrder": original._id }).orFail();
  assert.equal(replacement.orderStatus, "PENDING");
  assert.equal(replacement.exchange?.status, "REQUESTED");
  assert.equal(replacement.inventoryStatus, "COMMITTED");
  assert.ok(replacement.inventoryCommittedAt && replacement.createdAt <= replacement.inventoryCommittedAt);
  assert.equal(replacement.amountMinor, 0);
  assert.equal(replacement.paymentIntentId, undefined);
  assert.equal(replacement.products[0].size, "S");
  assert.equal(replacement.products[0].color, "blue");
  assert.equal(replacement.shippingAddress?.street, purchase.shippingAddress.street);
  assert.equal((await exchangeOptions(customer, input.orderId))[0].replacementOrderId, String(replacement._id));
  assert.equal((await exchangeOptions(customer, String(replacement._id)))[0].reason, "REPLACEMENT");
  await assert.rejects(requestInstantExchange(customer, { ...input, size: "L" }), { statusCode: 409 });

  const staff = new Types.ObjectId().toString();
  const previous = process.env.PLATFORM_ADMIN_IDS;
  process.env.PLATFORM_ADMIN_IDS = staff;
  t.after(() => {
    if (previous == null) delete process.env.PLATFORM_ADMIN_IDS;
    else process.env.PLATFORM_ADMIN_IDS = previous;
  });
  const admin = { userId: staff, principalType: "staff", user: { _id: staff, role: "Admin", company: new Types.ObjectId() } };
  const receive = (contextValue: object) => graphql({
    schema, contextValue, variableValues: { id: String(replacement._id) },
    source: "mutation($id:ID!){receiveExchangeReturn(replacementOrderId:$id){originalOrder status receivedAt deadline}}",
  });
  assert.ok((await receive(contextValue)).errors);
  const before = await graphql({
    schema, contextValue: admin, variableValues: { id: String(replacement._id) },
    source: 'mutation($id:ID!){updateOrderStatus(orderId:$id,orderStatus:SHIPPED,paymentStatus:PAID){orderStatus exchange{status}}}',
  });
  assert.equal(before.errors, undefined);
  assert.equal((await Order.findById(replacement._id).orFail()).orderStatus, "SHIPPED");
  const receipt = await receive(admin);
  assert.equal(receipt.errors, undefined);
  assert.deepEqual((await receive(admin)).data, receipt.data);
  assert.equal((await exchangeOptions(customer, input.orderId))[0].returnStatus, "RECEIVED");
  assert.equal((await Order.findById(original._id).orFail()).refundedAmountMinor, 0);
  const remaining = await Product.findById(product._id).orFail();
  assert.equal(remaining.stockQuantity, 2);
  assert.equal(remaining.reservedQuantity, 2);
});
