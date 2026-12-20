import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import Order = require("../Model/orderModel");
import { repurchaseRates } from "../Services/catalogTrust";
import { disposableDatabase } from "./helpers/database";

test("trust reads are batched and an exhausted aggregation budget omits the indicator", async t => {
  const ids = [new Types.ObjectId(), new Types.ObjectId()];
  const budgetError = Object.assign(new Error("MaxTimeMSExpired"), { code: 50 });
  const aggregate = t.mock.method(Order, "aggregate", async () => { throw budgetError; });
  assert.equal((await repurchaseRates([], true)).size, 0);
  assert.equal(aggregate.mock.callCount(), 0);
  assert.equal((await repurchaseRates(ids, true)).size, 0);
  assert.equal(aggregate.mock.callCount(), 1);
  budgetError.code = 292;
  assert.equal((await repurchaseRates(ids, false)).size, 0);
  budgetError.code = 101;
  await assert.rejects(repurchaseRates(ids, true), budgetError);
});

test("repurchases count distinct customers and orders, hide small samples and ignore ineligible payments", {
  skip: process.env.RUN_DB_TESTS !== "true", timeout: 30000,
}, async t => {
  t.after(await disposableDatabase());
  const shoe = new Types.ObjectId(), belt = new Types.ObjectId(), bag = new Types.ObjectId();
  const buyers = Array.from({ length: 20 }, () => new Types.ObjectId());
  const line = { productId: shoe, productType: "PHYSICAL", unitAmountMinor: 1200, quantity: 2 };
  const paid = {
    paymentLive: true, paymentStatus: "PAID", orderStatus: "COMPLETED", inventoryStatus: "COMMITTED",
    inventoryCommittedAt: new Date(), products: [line],
  };
  const digital = { ...line, productType: "DIGITAL" };
  await Order.insertMany([
    ...buyers.map((customer, i) => ({ ...paid, customer, products: [
      { ...line, size: "S" }, { ...line, size: "M" }, digital,
      { ...line, productId: belt }, ...(i < 19 ? [{ ...line, productId: bag }] : []),
    ] })),
    ...buyers.slice(0, 5).map(customer => ({ ...paid, customer })),
    { ...paid, customer: buyers[0] },
    { ...paid, customer: buyers[5], products: [digital] },
    ...[
      { paymentLive: false }, { paymentStatus: "REFUNDED" }, { refundedAmountMinor: 100 },
      { orderStatus: "CANCELED" }, { orderStatus: "PENDING" }, { inventoryStatus: "RESERVED" },
      { disputedAt: new Date() }, { inventoryCommittedAt: new Date(0) }, { customer: null },
      { products: [{ ...line, unitAmountMinor: 0 }] },
    ].map(fields => ({ ...paid, customer: buyers[6], ...fields })),
  ]);
  assert.deepEqual(await repurchaseRates([shoe, belt, bag], true), new Map([[String(shoe), 25], [String(belt), 0]]));
  assert.deepEqual(await repurchaseRates([shoe], true), new Map([[String(shoe), 25]]));
  assert.deepEqual(await repurchaseRates([shoe], false), new Map([[String(shoe), 5]]));
});
