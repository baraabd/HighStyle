import test from "node:test";
import assert from "node:assert/strict";
import mongoose = require("mongoose");
import { disposableDatabase } from "./helpers/database";
import Cart = require("../Model/cartModel");
import Order = require("../Model/orderModel");
import Product = require("../Model/physicalProductModel");
import { listPlans, options, reorder, subscribe, changePlan, nextCycle, runCycle } from "../Services/replenishment";
import { processDue } from "../Services/replenishmentWorker";
import resolvers = require("../GraphQL/Resolver/replenishmentResolver");

const now = new Date("2026-12-20T13:15:00Z");
const customer = "ab".repeat(12);
const stranger = "cd".repeat(12);
const selection = { orderId: customer, lineId: stranger };

test("replenishment cycles retain UTC time and collapse missed periods after downtime", () => {
  assert.equal(nextCycle(now, 30, now).toISOString(), "2027-01-19T13:15:00.000Z");
  assert.equal(nextCycle(now, 14, new Date("2027-01-17T13:15:00Z")).toISOString(), "2027-01-31T13:15:00.000Z");
  assert.equal(nextCycle(now, 14, new Date("2027-01-17T13:14:59Z")).toISOString(), "2027-01-17T13:15:00.000Z");
});

test("customer operations validate identity, dates, revisions and references before accessing data", async () => {
  const { Mutation, Query } = resolvers;
  const staff = { principalType: "staff", userId: customer, user: { _id: customer, role: "Admin" } };
  assert.throws(() => Query.replenishmentPlans(null, {}, {}), { statusCode: 401 });
  assert.throws(() => Mutation.reorderItem(null, selection, staff), { statusCode: 403 });
  assert.throws(() => Mutation.subscribeItem(null, { ...selection, intervalDays: 30 }, {}), { statusCode: 401 });
  assert.throws(() => Mutation.changeReplenishment(null, { action: "CANCEL", id: customer, revision: 1 }, staff), { statusCode: 403 });
  await assert.rejects(subscribe(customer, { ...selection, intervalDays: 0 }), { statusCode: 400 });
  await assert.rejects(changePlan(customer, { action: "SKIP", id: customer, revision: -1 }), { statusCode: 400 });
  await assert.rejects(options(customer, "invalid"), { statusCode: 400 });
});

test("consumables are repriced, owner-scoped and replenished atomically without charging or altering open checkouts",
  { skip: process.env.RUN_DB_TESTS !== "true" }, async t => {
    t.after(await disposableDatabase());
    const product = await Product.create({
      title: "Refill", price: 20, discount: 10, stockQuantity: 5, colors: ["Rose", "Clear"], sizes: ["50ml"],
      tags: ["consumable"], SKU: "R", company: new mongoose.Types.ObjectId(),
    });
    const order = await Order.create({
      customer, paymentStatus: "PAID", amountMinor: 2100, orderStatus: "DELIVERED",
      products: [{ productId: product._id, productType: "PHYSICAL", size: "50ml", color: "Rose", quantity: 2, unitAmountMinor: 1050 }],
    });
    const args = { orderId: String(order._id), lineId: String(order.products[0]._id) };
    assert.deepEqual(await options(stranger, args.orderId), []);
    await assert.rejects(reorder(stranger, args), { statusCode: 404 });
    await assert.rejects(subscribe(stranger, { ...args, intervalDays: 30 }), { statusCode: 404 });
    const [option] = await options(customer, args.orderId);
    assert.equal(option.unitAmountMinor, 1800);
    assert.equal(option.available, true);
    const cart = await reorder(customer, args);
    assert.equal(cart.totalAmount, 36);
    assert.equal(cart.products[0].color, "Rose");
    assert.equal(cart.products[0].size, "50ml");
    assert.equal((await reorder(customer, args)).products.length, 1);
    assert.equal(await Cart.countDocuments({ userId: stranger }), 0);

    const plan = await subscribe(customer, { ...args, intervalDays: 30 }, now);
    await assert.rejects(subscribe(customer, { ...args, intervalDays: 60 }, now), { statusCode: 409 });
    assert.deepEqual(await listPlans(stranger), []);
    const skip = { id: plan.id, revision: plan.revision, action: "SKIP" } as const;
    await assert.rejects(changePlan(stranger, skip, now), { statusCode: 409 });
    const skipped = await changePlan(customer, skip, now);
    assert.equal(skipped.nextAt, "2027-02-18T13:15:00.000Z");
    await assert.rejects(changePlan(customer, skip, now), { statusCode: 409 });
    const deferred = await changePlan(customer, { id: plan.id, action: "DEFER", revision: skipped.revision }, now);
    assert.equal(deferred.nextAt, "2027-02-25T13:15:00.000Z");
    assert.deepEqual(await processDue(new Date(skipped.nextAt)), { processed: 0, failed: 0 });

    const pending = await Order.create({ customer, activeCartKey: String(cart._id) });
    await assert.rejects(reorder(customer, args), { statusCode: 409 });
    await runCycle(plan.id, new Date(deferred.nextAt));
    const [blocked] = await listPlans(customer);
    assert.equal(blocked.lastResult, "UNAVAILABLE");
    assert.equal((await Cart.findById(cart._id))?.totalAmount, 36);
    await pending.deleteOne();
    await cart.deleteOne();
    await Product.updateOne({ _id: product._id }, { price: 25 });
    const due = new Date(blocked.nextAt);
    const cycles = await Promise.all([runCycle(plan.id, due), runCycle(plan.id, due)]);
    assert.equal(cycles.filter(Boolean).length, 1);
    assert.equal((await Cart.findOne({ userId: customer }))?.totalAmount, 45);
    assert.equal(await Order.countDocuments(), 1);
    const [ready] = await listPlans(customer);
    assert.equal(ready.lastResult, "IN_CART");
    assert.deepEqual(await processDue(new Date(ready.nextAt)), { processed: 1, failed: 0 });
    assert.equal((await Cart.findOne({ userId: customer }))?.products.length, 1);
    await Product.updateOne({ _id: product._id }, { reservedQuantity: 4 });
    assert.equal((await options(customer, args.orderId))[0].available, false);
    await assert.rejects(reorder(customer, args), { statusCode: 409 });
    await Product.updateOne({ _id: product._id }, { tags: [] });
    assert.deepEqual(await options(customer, args.orderId), []);
    const [current] = await listPlans(customer);
    await changePlan(customer, { id: plan.id, revision: current.revision, action: "CANCEL" }, now);
    assert.deepEqual(await listPlans(customer), []);
    assert.deepEqual(await processDue(new Date(current.nextAt)), { processed: 0, failed: 0 });
  });
