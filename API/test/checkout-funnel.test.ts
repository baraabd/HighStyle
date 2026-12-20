import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { funnelWindows, rankBottlenecks, type FunnelSample } from "../Domain/checkoutFunnel";
import { checkoutBottlenecks } from "../Services/checkoutFunnel";
import Physical = require("../Model/physicalProductModel");
import Digital = require("../Model/digitalProductModel");
import Order = require("../Model/orderModel");
import { disposableDatabase } from "./helpers/database";

test("the two adjacent days exclude open holds and span month boundaries", () => {
  const { start, split, end } = funnelWindows(new Date("2026-03-01T01:00:00Z"));
  assert.deepEqual([start, split, end].map(date => date.toISOString().slice(0, 10)),
    ["2026-02-27", "2026-02-28", "2026-03-01"]);
});

test("exit alerts compare rates, include the exact boundary, suppress noise and rank the largest rise first", () => {
  const row: FunnelSample = {
    step: "PAYMENT", dimension: "GATEWAY", segment: "TAP",
    attempts: 20, exits: 5, previousAttempts: 40, previousExits: 4,
  };
  const largest = { ...row, segment: "STRIPE", exits: 10 };
  assert.deepEqual(rankBottlenecks([
    { ...row, attempts: 19 }, { ...row, previousAttempts: 19, previousExits: 0 },
    { ...row, previousExits: 5 }, { ...row, exits: 1 }, row, largest,
  ]), [largest, row]);
  assert.equal(rankBottlenecks(Array.from({ length: 30 }, (_, i) => ({ ...row, segment: String(i) }))).length, 12);
});

test("a customer session cannot read merchant checkout data", async () => {
  const userId = String(new Types.ObjectId());
  await assert.rejects(checkoutBottlenecks({ userId, principalType: "customer", user: { _id: userId } }), { statusCode: 403 });
});

test("checkout cohorts count each owned order once and suppress pending, recent, mixed and low-diversity samples", {
  skip: process.env.RUN_DB_TESTS !== "true", timeout: 30000,
}, async t => {
  t.after(await disposableDatabase());
  const company = new Types.ObjectId();
  const other = new Types.ObjectId();
  const userId = String(new Types.ObjectId());
  const staff = { userId, principalType: "staff", user: { _id: userId, role: "User", company } };
  const physical = await Physical.create({ company, title: "Bag", SKU: "A", price: 20, stockQuantity: 50 });
  const foreign = await Physical.create({ company: other, title: "Hat", SKU: "B", price: 12, stockQuantity: 50 });
  const digital = await Digital.create({
    company, title: "Pattern", SKU: "C", price: 5, licenseType: "lifetime", fileFormat: "PDF", fileSize: "2 MB",
  });
  const products = [
    { productType: "PHYSICAL" as const, productId: physical._id },
    { productType: "DIGITAL" as const, productId: digital._id },
  ];
  const hour = 3600_000;
  const recent = new Date(Date.now() - 3 * hour);
  const previous = new Date(Date.now() - 27 * hour);
  const oneBuyer = new Types.ObjectId();

  function reservation(i: number, current: boolean) {
    return {
      products, customer: new Types.ObjectId(), inventoryReservedAt: current ? recent : previous,
      paymentProvider: "TAP" as const,
      paymentStatus: current && i < 12 ? "FAILED" as const : i === 18 ? "REFUNDED" as const : "PAID" as const,
      ...(current && i < 5 ? {} : { checkoutSessionId: "session_" + new Types.ObjectId() }),
      shippingAddress: { country: "sa", postalCode: "01-234" },
    };
  }
  await Order.insertMany(Array.from({ length: 25 }, (_, i) => [
    reservation(i, true), reservation(i, false),
    { ...reservation(i, true), products: [...products, { productType: "PHYSICAL" as const, productId: foreign._id }] },
    { ...reservation(i, true), products: [] },
    { ...reservation(i, true), products: [{ productType: "DIGITAL" as const, productId: physical._id }] },
    { ...reservation(i, true), paymentStatus: "PENDING" as const },
    { ...reservation(i, true), inventoryReservedAt: new Date() },
  ]).flat());
  const rows = await checkoutBottlenecks(staff);
  assert.equal(rows.length, 6);
  assert.deepEqual(new Set(rows.map(row => row.segment)), new Set(["ALL", "TAP", "SA · 01234"]));
  for (const row of rows) {
    assert.equal(row.previousAttempts, 25);
    assert.equal(row.previousExits, 0);
    assert.equal(row.attempts, row.step === "SETUP" ? 25 : 20);
    assert.equal(row.exits, row.step === "SETUP" ? 5 : 7);
  }
  assert.deepEqual(await checkoutBottlenecks({ ...staff, user: { ...staff.user, company: other } }), []);
  await Order.updateMany({}, { $set: { customer: oneBuyer } });
  assert.deepEqual(await checkoutBottlenecks(staff), []);
});
