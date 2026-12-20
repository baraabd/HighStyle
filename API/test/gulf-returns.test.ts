import { CI_URI } from "../shared/demo-ci-target.js";
import { z } from "zod";
import stripeClient = require("../Services/stripeClient");
import { disposableDatabase } from "./helpers/database";
import test from "node:test";
import assert from "node:assert/strict";

import mongoose from "mongoose";
import { TapProvider } from "../Gulf/tap";
import type { Review } from "../Gulf/returns/policy";
import { ReturnsService, PaymentService, type RefundCommand } from "../Gulf/returns";
import { eligibility, refundAmount, requestInput, returnDeadline, shipmentInput } from "../Gulf/returns/policy";
import ReturnRequest = require("../Model/returnRequestModel");
import Order = require("../Model/orderModel");
import { applyPaymentEvent, applyTapEvent } from "../Services/paymentSettlement";
import Transaction = require("../Model/transactionModel");

const order = {
  customer: new mongoose.Types.ObjectId(),
  bgReturnable: true, bgOrderId: 20, externalOrderId: 35, deliveredAt: new Date("2026-03-15T12:00:00Z"),
  currency: "sar", amountMinor: 23000, shippingMinor: 3000, products: [{ quantity: 2 }],
  paymentStatus: "PAID" as const, paymentProvider: "STRIPE" as const, paymentLive: false, refundedAmountMinor: 0,
  paymentIntentId: "pi_return", orderStatus: "DELIVERED" as const, inventoryStatus: "COMMITTED" as const,
};
const input = { orderId: String(new mongoose.Types.ObjectId()), reason: "SIZE", quantity: 1, unused: true, tags: true, packaging: true } as const;

test("return deadline is exclusive, UTC and measured from delivery only", () => {
  const end = new Date("2026-03-29T12:00:00Z");
  const within = new Date(end.getTime() - 1);
  assert.deepEqual(eligibility(order, 2, within), end);
  assert.throws(() => eligibility(order, 2, within, new Date(end.getTime() + 1)), /deadline/);
  for (const date of [end, new Date(end.getTime() + 1)]) {
    assert.throws(() => eligibility(order, 1, date), /14-day/);
  }
  for (const patch of [
    { deliveredAt: undefined }, { orderStatus: "SHIPPED" }, { bgReturnable: false }, { bgReturnable: undefined },
    { paymentStatus: "PENDING" }, { disputedAt: within }, { refundedAmountMinor: 1 },
  ]) assert.throws(() => eligibility({ ...order, ...patch }, 1, within));
  assert.throws(() => eligibility(order, 3, within));
});

test("supplier faults need evidence and explanation, condition flags cannot be forged", () => {
  for (const key of ["unused", "tags", "packaging"]) {
    assert.equal(requestInput.safeParse({ ...input, [key]: false }).success, false);
  }
  const fault = { ...input, reason: "WRONG", note: "Different colour" };
  assert.equal(requestInput.safeParse(fault).success, false);
  for (const link of ["http://example.test/a", "invalid URL", "https://user:pass@example.test/a"]) {
    assert.equal(requestInput.safeParse({ ...fault, evidence: [link] }).success, false);
  }
  assert.ok(requestInput.safeParse({ ...fault, evidence: ["https://example.test/a"] }).success);
  assert.equal(requestInput.safeParse({ ...input, refundMinor: 100 }).success, false);
  assert.equal(requestInput.safeParse({ ...input, quantity: 1.5 }).success, false);
});

test("express couriers only with a tracking reference", () => {
  const shipment = { orderId: input.orderId, carrier: "DHL", trackingNumber: "0123456789" };
  for (const carrier of ["DHL", "FEDEX", "UPS"]) assert.ok(shipmentInput.safeParse({ ...shipment, carrier }).success);
  assert.equal(shipmentInput.safeParse({ ...shipment, carrier: "POST" }).success, false);
  assert.equal(shipmentInput.safeParse({ ...shipment, trackingNumber: "  " }).success, false);
});

test("refund distinguishes responsibility, applies shipping once and preserves money granularity", () => {
  assert.equal(refundAmount(order, input, 500), 9500);
  assert.equal(refundAmount(order, { ...input, quantity: 2 }, 500), 19500);
  assert.equal(refundAmount(order, { reason: "DEFECT", quantity: 2 }, 0), 23000);
  assert.equal(refundAmount(order, { reason: "WRONG", quantity: 1 }, 0), 11500);
  assert.equal(refundAmount({ ...order, currency: "bhd", amountMinor: 23010 }, input, 0), 10010);
  assert.throws(() => refundAmount({ ...order, currency: "kwd" }, input, 9));
  assert.throws(() => refundAmount(order, { reason: "DEFECT", quantity: 1 }, 1));
  assert.throws(() => refundAmount(order, input, 10000));
  assert.throws(() => refundAmount(order, input, -1));
});

function paymentEnv(t: test.TestContext) {
  const previous = process.env.PAYMENTS_ENABLED;
  process.env.PAYMENTS_ENABLED = "true";
  t.after(() => {
    if (previous == null) delete process.env.PAYMENTS_ENABLED;
    else process.env.PAYMENTS_ENABLED = previous;
  });
}

test("Stripe retries preserve the key, recover lost responses and stop at stale or unrelated refunds", async t => {
  paymentEnv(t);
  const service = new PaymentService(new TapProvider());
  const command: RefundCommand = {
    orderId: String(new mongoose.Types.ObjectId()), paidMinor: 23000,
    provider: "STRIPE", reference: input.orderId, startedAt: new Date(), allowCreate: true,
    intent: "pi_return", amount: 9500, currency: "sar",
  };
  const page: { has_more: boolean; data: object[] } = { has_more: false, data: [] };
  const keys: string[] = [];
  const refunds = {
    list: async () => page,
    create: async (params: object, options: { idempotencyKey: string }) => {
      keys.push(options.idempotencyKey);
      if (keys.length === 2) page.data.push({ ...params, currency: "sar", id: "re_emulated", status: "succeeded" });
      throw new Error("response lost");
    },
  };
  const paymentIntents = { retrieve: async () => ({
    id: command.intent, amount_received: 23000, currency: "sar", status: "succeeded",
    livemode: false, metadata: { orderId: command.orderId },
  }) };
  t.mock.method(stripeClient, "getStripe", () => ({ refunds, paymentIntents }));
  await assert.rejects(service.refund({ ...command, orderId: input.orderId }), /original payment/);
  await assert.rejects(service.refund({ ...command, paidMinor: 23001 }), /original payment/);
  await assert.rejects(service.refund(command), /response lost/);
  await assert.rejects(service.refund(command), /response lost/);
  assert.deepEqual(await service.refund(command), { id: "re_emulated", succeeded: true });
  for (const patch of [{ reference: "other" }, { currency: "aed" }, { amount: 50 }]) {
    await assert.rejects(service.refund({ ...command, ...patch }), /reconciliation/);
  }
  page.data.length = 0;
  await assert.rejects(service.refund({ ...command, startedAt: new Date(0) }), /Reconcile/);
  await assert.rejects(service.refund({ ...command, allowCreate: false }), /Reconcile/);
  assert.deepEqual(keys, Array(2).fill("highstyle-return-" + input.orderId));
});

test("payment method is pinned, and a disabled merchant cannot trigger either refund adapter", async t => {
  paymentEnv(t);
  const tap = new TapProvider();
  const refund = t.mock.method(tap, "refund", async () => ({ id: "re_tap", succeeded: false }));
  const service = new PaymentService(tap);
  // Exercise invalid runtime input at the payment boundary.
  const command: RefundCommand = { orderId: input.orderId, paidMinor: 23000, provider: "TAP",
    reference: input.orderId, intent: "chg_local", amount: 9500, currency: "sar", startedAt: new Date(), allowCreate: true };
  await assert.rejects(Reflect.apply(service.refund, service, [Object.assign({}, command, { provider: "unknown" })]), /provider/);
  assert.equal((await service.refund(command)).id, "re_tap");
  process.env.PAYMENTS_ENABLED = "false";
  for (const provider of ["TAP", "STRIPE"] as const) {
    await assert.rejects(service.refund({ ...command, provider }), /unavailable/);
  }
  assert.equal(refund.mock.callCount(), 1);
});

async function capturedOrder(values: object = {}) {
  const purchase = await Order.create({ ...order, deliveredAt: new Date(), ...values });
  assert.ok(purchase.amountMinor && purchase.customer && purchase.paymentIntentId && purchase.paymentProvider);
  await Transaction.create({
    order: purchase._id, user: purchase.customer, transactionId: purchase.paymentIntentId,
    paymentGateway: purchase.paymentProvider, transactionStatus: "SUCCESSFUL",
    amountMinor: purchase.amountMinor, currency: purchase.currency, transactionAmount: purchase.amountMinor / 100,
  });
  return purchase;
}

async function verifyTapSettlement() {
  const purchase = await capturedOrder({
    bgOrderId: 21, externalOrderId: 36, paymentIntentId: "chg_local",
    paymentProvider: "TAP", checkoutSessionId: "chg_local", checkoutCreateStartedAt: new Date(),
  });
  const item = await ReturnRequest.create({
    reason: "DEFECT", quantity: 2, unused: true, tags: true, packaging: true,
    order: purchase._id, status: "REFUND_PENDING", deadline: new Date(),
    inspectedAt: new Date(), refundMinor: purchase.amountMinor, refundId: "re_tap",
  });
  const confirmation = {
    orderId: String(purchase._id), chargeId: purchase.paymentIntentId, state: "REFUNDED",
    amountMinor: purchase.amountMinor, currency: purchase.currency, id: "tap_re_tap_REFUNDED",
    returnId: String(item._id), refundId: item.refundId, refundMinor: item.refundMinor,
  };
  for (const patch of [{ refundId: "re_other", id: "tap_re_other_REFUNDED" }, { returnId: input.orderId }, { refundMinor: 100 }]) {
    await assert.rejects(applyTapEvent({ ...confirmation, ...patch }), /Tap refund/);
  }
  const ledger = () => Transaction.findOne({ order: purchase._id }).orFail();
  assert.equal((await ledger()).transactionStatus, "SUCCESSFUL");
  assert.equal((await Order.findById(purchase._id).orFail()).refundedAmountMinor, 0);
  assert.equal((await ReturnRequest.findById(item._id).orFail()).status, "REFUND_PENDING");
  await applyTapEvent(confirmation);
  assert.equal((await applyTapEvent(confirmation)).duplicate, true);
  assert.equal((await ledger()).transactionStatus, "REFUNDED");
  assert.equal((await ReturnRequest.findById(item._id).orFail()).status, "REFUNDED");
}

async function verifyGraphQL(input: { orderId: string }, owner: string) {
  const { graphql }: typeof import("graphql") = require("graphql");
  const { buildSchema }: typeof import("../app") = require("../app");
  const { services }: typeof import("../Gulf") = require("../Gulf");
  const schema = await buildSchema();
  const customer = { userId: owner, user: { _id: owner }, principalType: "customer" };
  const mutation = "mutation($input:GulfReturnInput!){ requestGulfReturn(input:$input){status deadline evidence refundId} }";
  const request = (contextValue: object) => graphql({ schema, source: mutation, variableValues: { input }, contextValue });
  const previous = process.env.GULF_ENABLED;
  process.env.GULF_ENABLED = "true";
  const { ctx } = await services();
  try {
    const anonymous = (await request({})).errors?.[0].originalError;
    assert.ok(anonymous && "statusCode" in anonymous);
    assert.equal(anonymous.statusCode, 401);
    const result = await request(customer);
    assert.equal(result.errors, undefined);
    const record = z.object({
      status: z.string(), deadline: z.string(), evidence: z.null(), refundId: z.null(),
    }).parse(result.data?.requestGulfReturn);
    assert.equal(record.status, "REQUESTED");
    assert.ok(Number.isFinite(Date.parse(record.deadline)));
    assert.equal(record.evidence, null);
    assert.equal(record.refundId, null);
    const restricted = await graphql({
      schema, contextValue: customer, variableValues: { input: { orderId: input.orderId, action: "APPROVE" } },
      source: "mutation($input:GulfReviewInput!){ reviewGulfReturn(input:$input){status} }",
    });
    const denied = restricted.errors?.[0].originalError;
    assert.ok(denied && "statusCode" in denied);
    assert.equal(denied.statusCode, 403);
  } finally {
    await ctx.close();
    if (previous == null) delete process.env.GULF_ENABLED;
    else process.env.GULF_ENABLED = previous;
  }
}

test("RMA, tracking verification, receipt, inspection and settlement share one return", {
  skip: process.env.RUN_DB_TESTS !== "true" && "Requires an isolated replica set", timeout: 30000,
}, async () => {
  assert.equal(process.env.MONGODB_TEST_URI, CI_URI);
  assert.notEqual(process.env.STRIPE_MODE, "live");
  const dispose = await disposableDatabase();
  try {
    const purchase = await capturedOrder();
    const owner = String(order.customer);
    const orderId = String(purchase._id);
    const calls: RefundCommand[] = [];
    const service = new ReturnsService({
      assertConfigured: () => assert.fail("Unexpected checkout"), start: async () => assert.fail("Unexpected checkout"),
      refund: async command => {
      calls.push(command);
      return { id: "re_local", succeeded: true };
    } });
    const request = { ...input, orderId };
    const shipment = { orderId, carrier: "DHL", trackingNumber: "0123456789" } as const;
    const review = (action: Review["action"], data = {}) => service.review({ orderId, action, ...data });
    await assert.rejects(service.request(input.orderId, request), /not found/);
    const [first, second] = await Promise.all([service.request(owner, request), service.request(owner, request)]);
    assert.ok("_id" in first && "_id" in second);
    assert.equal(String(first._id), String(second._id));
    assert.equal(await ReturnRequest.countDocuments(), 1);
    await verifyGraphQL(request, owner);
    await assert.rejects(service.request(owner, { ...request, quantity: 2 }), /already/);
    await assert.rejects(service.ship(owner, shipment), /approval/);
    await assert.rejects(review("INSPECT"), /receipt/);
    await assert.rejects(review("APPROVE"), /authorization/);
    const approval = {
      rma: "RMA-TEST", address: "Warehouse 1", deductionMinor: 500,
      note: "Agreed return shipping", labelUrl: "https://example.test/label.pdf",
    };
    assert.equal((await review("APPROVE", approval)).refundMinor, 9500);
    await assert.rejects(service.ship(input.orderId, shipment), /not found/);
    await service.ship(owner, shipment);
    await assert.rejects(review("RECEIVE"), /status/);
    await Order.updateOne({ _id: orderId }, { $set: { refundedAmountMinor: 1 } });
    await assert.rejects(review("VERIFY"), /payment/);
    await Order.updateOne({ _id: orderId }, { $set: {
      refundedAmountMinor: 0, deliveredAt: new Date(Date.now() - 15 * 86400000),
    } });
    await assert.rejects(review("VERIFY"), /14-day/);
    await Order.updateOne({ _id: orderId }, { $set: { deliveredAt: purchase.deliveredAt } });
    const recorded = await ReturnRequest.findOne({ order: orderId }).orFail();
    assert.ok(recorded.shippedAt);
    await ReturnRequest.updateOne({ order: orderId }, { $set: { shippedAt: new Date(Date.now() + 600000) } });
    await assert.rejects(review("VERIFY"), /dispatch/);
    await ReturnRequest.updateOne({ order: orderId }, { $set: { shippedAt: recorded.shippedAt } });
    await review("VERIFY");
    await review("RECEIVE");
    assert.equal(calls.length, 0);
    const concurrent = await Promise.all([review("INSPECT"), review("INSPECT")]);
    assert.ok(concurrent.every(item => item.status === "REFUND_PENDING"));
    await review("INSPECT");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].amount, 9500);
    assert.equal(calls[0].reference, String(first._id));
    const event = {
      id: "evt_gulf_return", livemode: false, type: "charge.refunded",
      data: { object: { payment_intent: order.paymentIntentId, currency: "sar", amount: 23000, amount_refunded: 9500 } },
    };
    await applyPaymentEvent(event);
    assert.deepEqual(await applyPaymentEvent(event), { duplicate: true });
    assert.equal((await ReturnRequest.findById(first._id).orFail()).status, "REFUNDED");
    assert.equal((await Transaction.findOne({ order: orderId }).orFail()).transactionStatus, "PARTIALLY_REFUNDED");
    await review("RETRY");
    assert.equal(calls.length, 1);
    const deliveredAt = new Date(Date.now() - 15 * 86400000);
    const earlier = await capturedOrder({ bgOrderId: 22, externalOrderId: 37, paymentIntentId: "pi_earlier", deliveredAt });
    const deadline = returnDeadline(deliveredAt);
    await ReturnRequest.create({
      rma: "RMA-EARLIER", address: approval.address, order: earlier._id, reason: "SIZE", quantity: 1, unused: true, tags: true, packaging: true,
      carrier: "DHL", trackingNumber: "0123456788", status: "SHIPPED", approvedAt: deliveredAt, deadline,
      shippedAt: new Date(deadline.getTime() - 1),
    });
    const verified = await service.review({ orderId: String(earlier._id), action: "VERIFY" });
    assert.equal(verified.status, "VERIFIED", "A timely dispatch can be verified after the deadline");
    await verifyTapSettlement();
  } finally {
    await dispose();
  }
});
