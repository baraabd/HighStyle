import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { PaymentService, type RefundCommand } from "../Gulf/payment";
import { TapProvider } from "../Gulf/tap";
import Order = require("../Model/orderModel");
import PaymentEvent = require("../Model/paymentEventModel");
import Product = require("../Model/physicalProductModel");
import Transaction = require("../Model/transactionModel");
import { applyPaymentEvent, applyTapEvent } from "../Services/paymentSettlement";
import stripeClient = require("../Services/stripeClient");
import { disposableDatabase } from "./helpers/database";

test("Stripe verifies the original payment even when reconciling an existing refund", async t => {
  const previous = { ...process.env };
  t.after(() => { process.env = previous; });
  Object.assign(process.env, { PAYMENTS_ENABLED: "true", STRIPE_MODE: "test" });
  const command: RefundCommand = {
    orderId: String(new Types.ObjectId()), reference: String(new Types.ObjectId()), startedAt: new Date(),
    provider: "STRIPE", paidMinor: 5000, amount: 2000, currency: "sar", intent: "pi_settled",
    refundId: "re_existing", allowCreate: false,
  };
  const receipt = t.mock.fn(async () => ({
    id: command.refundId, amount: command.amount, status: "succeeded", currency: command.currency,
    payment_intent: command.intent, metadata: { highstyleReturn: command.reference },
  }));
  t.mock.method(stripeClient, "getStripe", () => ({
    paymentIntents: { retrieve: async () => ({
      id: command.intent, status: "succeeded", livemode: false, amount_received: command.paidMinor,
      currency: command.currency, metadata: { orderId: command.orderId },
    }) },
    refunds: { retrieve: receipt },
  }));
  const service = new PaymentService(new TapProvider());
  for (const patch of [{ amount: -1 }, { amount: 2.5 }, { amount: 5001 }, { paidMinor: 4999 },
    { orderId: command.reference }, { refundId: "" }]) {
    await assert.rejects(service.refund({ ...command, ...patch }), /reconciliation/);
  }
  assert.equal(receipt.mock.callCount(), 0);
  assert.deepEqual(await service.refund(command), { id: command.refundId, succeeded: true });
  assert.equal(receipt.mock.callCount(), 1);
});

test("Stripe pins authorization and payment mode through failure, capture, refund and dispute", {
  skip: process.env.RUN_DB_TESTS !== "true" && "Requires an isolated replica set", timeout: 30000,
}, async t => {
  assert.notEqual(process.env.STRIPE_MODE, "live");
  t.after(await disposableDatabase());
  const customer = new Types.ObjectId();
  const product = await Product.create({ title: "Test", SKU: "BG:settlement", price: 50,
    company: new Types.ObjectId(), stockQuantity: 2, reservedQuantity: 1 });
  const purchase = await Order.create({
    bgOrderId: 1, checkoutLive: false, paymentProvider: "STRIPE", customer,
    amountMinor: 5000, currency: "sar", checkoutSessionId: "cs_bound", inventoryStatus: "RESERVED",
    products: [{ productId: product._id, productType: "PHYSICAL", quantity: 1 }],
  });
  const metadata = { orderId: String(purchase._id), customerId: String(customer) };
  const settle = (id: string, type: string, payload: object) => applyPaymentEvent({
    id: "evt_" + id, type, livemode: false, data: { object: { currency: "sar", ...payload } },
  });
  const authorize = (intent: string) => settle(intent, "payment_intent.amount_capturable_updated", {
    id: intent, metadata, amount: 5000, amount_capturable: 5000, status: "requires_capture",
  });
  const session = { id: purchase.checkoutSessionId, metadata, amount_total: 5000, payment_intent: "pi_wrong" };
  await authorize("pi_bound");
  await assert.rejects(authorize("pi_wrong"), /Authorization mismatch/);
  await assert.rejects(settle("failure", "checkout.session.async_payment_failed", session), /Authorization mismatch/);
  await assert.rejects(settle("paid", "checkout.session.completed", { ...session, payment_status: "paid" }), /Authorization mismatch/);
  assert.equal((await Order.findById(purchase._id).orFail()).authorizedIntent, "pi_bound");
  assert.equal((await Product.findById(product._id).orFail()).reservedQuantity, 1);
  assert.equal(await PaymentEvent.countDocuments(), 1);
  const pay = () => settle("paid", "checkout.session.completed", {
    ...session, payment_intent: { id: "pi_bound" }, payment_status: "paid",
  });
  const results = await Promise.all([pay(), pay()]);
  assert.equal(results.filter(result => result.duplicate).length, 1);
  assert.equal(await Transaction.countDocuments({ order: purchase._id }), 1);
  assert.equal((await Product.findById(product._id).orFail()).stockQuantity, 1);
  const charge = { payment_intent: "pi_bound", amount: 5000 };
  const refund = () => settle("refund", "charge.refunded", { ...charge, amount_refunded: 1200 });
  const dispute = () => settle("dispute", "charge.dispute.created", charge);
  await Order.updateOne({ _id: purchase._id }, { $set: { paymentLive: true } });
  await assert.rejects(refund(), /mode mismatch/);
  await assert.rejects(dispute(), /mode mismatch/);
  assert.equal(await PaymentEvent.countDocuments(), 2);
  await Order.updateOne({ _id: purchase._id }, { $set: { paymentLive: false } });
  await refund();
  await dispute();
  const adjusted = await Order.findById(purchase._id).orFail();
  assert.equal(adjusted.refundedAmountMinor, 1200);
  assert.ok(adjusted.disputedAt);

  const tap = await Order.create({ bgOrderId: 2, checkoutLive: true, paymentProvider: "TAP",
    checkoutCreateStartedAt: new Date(), customer, amountMinor: 5000, currency: "sar" });
  await assert.rejects(applyTapEvent({
    id: "tap_chg_test_AUTHORIZED", state: "AUTHORIZED", chargeId: "chg_test",
    orderId: String(tap._id), amountMinor: 5000, currency: "sar",
  }), /Tap checkout mismatch/);
  assert.equal(await PaymentEvent.countDocuments({ order: tap._id }), 0);
});
