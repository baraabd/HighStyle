import { provider } from "./helpers/cj";
import { initializeControl } from "../Cj/control";
import { ensureFulfillmentIndexes, fulfillOrder } from "../Cj/fulfillment";
import { handleTracking } from "../Cj/tracking";
import { runTicket } from "../Cj/queue";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { cjCheckout } from "../Cj/paymentPolicy";
import { cjReturnInput, customerCjReturns, listCjReturns, refundCjReturn, requestCjReturn, reviewCjReturn } from "../Cj/paymentReturns";
import taskStore = require("../Cj/tasks");
import { cjReturnMutations, cjReturnQueries } from "../Cj/paymentGraph";
import { createCheckout } from "../Services/checkout";
import { applyPaymentEvent } from "../Services/paymentSettlement";
import { exchangePolicy } from "../Domain/exchange";
import { eligibleForGrace } from "../Services/gracePolicy";
import stripeClient = require("../Services/stripeClient");
import Cart = require("../Model/cartModel");
import Order = require("../Model/orderModel");
import Product = require("../Model/physicalProductModel");
import PaymentEvent = require("../Model/paymentEventModel");
import Transaction = require("../Model/transactionModel");
import { disposableDatabase } from "./helpers/database";
import { type CheckoutParams, fakeSession } from "./helpers/stripe";

const { DeferCjTask, ensureTaskIndexes, tasks } = taskStore;

function sandbox(t: test.TestContext) {
  const prior = { ...process.env };
  t.after(() => { process.env = prior; });
  const company = new Types.ObjectId();
  Object.assign(process.env, {
    CJ_COMPANY_ID: String(company), CJ_ENABLED: "true", PAYMENTS_ENABLED: "true", STRIPE_MODE: "test",
    LIVE_PAYMENTS_APPROVED: "false", STRIPE_SECRET_KEY: ["rk", "test", randomUUID()].join("_"),
    STRIPE_WEBHOOK_SECRET: "whsec_" + randomUUID(), FRONTEND_URL: "http://localhost:3000",
  });
  return company;
}

test("CJ checkout refuses unsupported, mixed, untrusted or live carts before charging", t => {
  const company = sandbox(t);
  const local = { productType: "PHYSICAL" };
  const line = { ...local, cjVid: "variant-A", cjCountryCode: "DE", cjCompanyId: String(company) };
  assert.deepEqual(cjCheckout([local], "US", 200), {});
  assert.deepEqual(cjCheckout([line], "Sweden", 0), {
    cjCompanyId: String(company), paymentProvider: "STRIPE", checkoutLive: false,
  });
  for (const other of [local, { ...line, cjCountryCode: "IT" }, { ...line, cjCountryCode: "CN" },
    { ...line, cjCompanyId: String(new Types.ObjectId()) }, { ...line, cjVid: "x".repeat(51) }]) {
    assert.throws(() => cjCheckout([line, other], "SE", 0));
  }
  assert.throws(() => cjCheckout(Array.from({ length: 21 }, (_, i) => ({ ...line, cjVid: "vid-" + i })), "SE", 0));
  assert.throws(() => cjCheckout([line], "SE", 50));
  assert.throws(() => cjCheckout([line], "US", 0));
  const order = new Order({ cjCompanyId: company, products: [local] });
  assert.equal(eligibleForGrace(order), false);
  assert.equal(exchangePolicy(order, order.products[0], undefined, new Date()).reason, "SUPPLIER");
  for (const [key, value] of Object.entries({
    CJ_ENABLED: "false", LIVE_PAYMENTS_APPROVED: "true", STRIPE_MODE: "live", PAYMENTS_ENABLED: "false",
    STRIPE_SECRET_KEY: "", STRIPE_WEBHOOK_SECRET: "",
  })) {
    const current = process.env[key];
    process.env[key] = value;
    assert.throws(() => cjCheckout([line], "SE", 0), /Stripe test checkout/);
    process.env[key] = current;
  }
});

test("CJ RMA does not accept a client refund amount or an unverified identity", t => {
  const company = sandbox(t);
  const input = { orderId: String(company), reason: "WRONG", quantity: 1, lineIndex: 0, note: "Different color" };
  assert.equal(cjReturnInput.safeParse(input).success, false);
  const valid = { ...input, evidence: ["https://example.test/evidence"] };
  assert.equal(cjReturnInput.safeParse(valid).success, true);
  for (const patch of [{ refundMinor: 5 }, { quantity: -1 }, { lineIndex: 100 }, { evidence: ["http://example.test"] }]) {
    assert.equal(cjReturnInput.safeParse({ ...valid, ...patch }).success, false);
  }
  const guest = { userId: input.orderId, user: { _id: company, isGuest: true }, principalType: "customer" };
  assert.throws(() => cjReturnQueries.myCjReturns(null, input, guest), { statusCode: 403 });
  assert.throws(() => cjReturnMutations.requestCjReturn(null, { input }, guest), { statusCode: 403 });
  assert.throws(() => cjReturnMutations.reviewCjReturn(null, { input }, guest), { statusCode: 403 });
  assert.throws(() => cjReturnQueries.cjReturns(null, {}, {}), { statusCode: 401 });
});

test("CJ checkout, verified payment, durable dispatch, two line refunds and replay share one ledger", {
  skip: process.env.RUN_DB_TESTS !== "true", timeout: 60000,
}, async t => {
  const company = sandbox(t);
  const dispose = await disposableDatabase();
  t.after(dispose);
  await ensureTaskIndexes();
  const customer = new Types.ObjectId();
  const owner = String(customer);
  const context = { userId: owner, principalType: "customer", user: { _id: customer, email: "fixture@example.invalid" } };
  const products = await Product.create(["A", "B"].map((letter, index) => ({
    title: "Test " + letter, SKU: "CJ-DE-" + letter, price: 10 + index, stockQuantity: 5, company,
    cjPid: "P", cjVid: "V-" + letter, cjCountryCode: "DE" as const, cjSyncedAt: new Date(),
  })));
  const cart = await Cart.create({
    userId: customer, totalAmount: 0.02,
    products: products.map(product => ({ ProductID: product._id, title: "Forged", price: 0.01, quantity: 1, totalAmount: 0.01 })),
  });
  const stripe = { checkout: { sessions: {
    create: async (params: CheckoutParams) => fakeSession("cs_cj_" + params.client_reference_id, params),
  } } };
  const args = { cartId: String(cart._id), shippingAddress: {
    street: "1 Test", city: "Gothenburg", state: "Test", country: "SE", postalCode: "41101",
  } };
  await assert.rejects(createCheckout({ ...args, walletMinor: 100 }, context, stripe));
  const { order: orderId } = await createCheckout(args, context, stripe);
  const read = () => Order.findById(orderId).select("+cjReturns").orFail();
  const order = await read();
  assert.equal(order.amountMinor, 2100);
  assert.equal(String(order.cjCompanyId), String(company));
  assert.deepEqual(order.products.map(line => line.cjVid), ["V-A", "V-B"]);
  const intent = "pi_cj_test";
  const event = { type: "checkout.session.completed", id: "evt_cj_unpaid", livemode: false, data: { object: {
    id: order.checkoutSessionId, currency: "usd", amount_total: 2100, payment_intent: intent,
    payment_status: "unpaid", metadata: { orderId, customerId: owner },
  } } };
  await applyPaymentEvent(event);
  assert.equal(await tasks().countDocuments(), 0);
  const paid = { ...event, type: "checkout.session.async_payment_succeeded", id: "evt_cj_paid",
    data: { object: { ...event.data.object, payment_status: "paid" } } };
  await assert.rejects(applyPaymentEvent({ ...paid, livemode: true }));
  await assert.rejects(applyPaymentEvent({ ...paid, data: { object: { ...paid.data.object, amount_total: 1 } } }));
  assert.equal(await PaymentEvent.countDocuments({ _id: paid.id }), 0);
  const write = t.mock.method(taskStore, "enqueueCj", async () => { throw new Error("Outbox unavailable"); });
  await assert.rejects(applyPaymentEvent(paid), /Outbox unavailable/);
  write.mock.restore();
  assert.equal((await read()).paymentStatus, "PENDING");
  assert.equal(await Transaction.countDocuments({ order: orderId }), 0);
  assert.equal(await PaymentEvent.countDocuments({ _id: paid.id }), 0);
  process.env.CJ_ENABLED = "false";
  await Promise.all([applyPaymentEvent(paid), applyPaymentEvent(paid)]);
  process.env.CJ_ENABLED = "true";
  await applyPaymentEvent({ ...paid, id: "evt_cj_another" });
  assert.equal(await tasks().countDocuments({ company: String(company), kind: "fulfill", key: orderId }), 1);
  assert.equal((await read()).editUntil, undefined);
  const request = { orderId, quantity: 1, lineIndex: 0, reason: "CHANGE" };
  await assert.rejects(requestCjReturn(owner, request), /delivery/);
  await Promise.all([initializeControl(String(company)), ensureFulfillmentIndexes()]);
  const ticket = await tasks().findOne({ kind: "fulfill", key: orderId });
  assert.ok(ticket);
  const cj = provider(orderId);
  await runTicket(String(company), {
    data: { id: ticket._id }, async moveToDelayed() { assert.fail("Paid checkout should dispatch"); },
  }, async task => {
    assert.equal(task.kind, "fulfill");
    await fulfillOrder(cj.client, task.payload.orderId);
    return {};
  });
  assert.deepEqual(cj.writes, ["/shopping/order/createOrderV2"]);
  assert.equal((await read()).supplierStatus, "UNPAID");
  cj.state.orderStatus = "DELIVERED";
  cj.state.trackNumber = "HS0123456789";
  await handleTracking(cj.client, { orderId: cj.state.orderId });
  assert.equal((await read()).orderStatus, "DELIVERED");
  await Order.updateOne({ _id: orderId }, { $set: { deliveredAt: new Date(0) } });
  await assert.rejects(requestCjReturn(owner, request), /14 days/);
  await Order.updateOne({ _id: orderId }, { $set: { deliveredAt: new Date() } });
  await assert.rejects(requestCjReturn(String(company), request), { statusCode: 404 });
  await assert.rejects(requestCjReturn(owner, { ...request, quantity: 2 }));
  const [first, repeated] = await Promise.all([requestCjReturn(owner, request), requestCjReturn(owner, request)]);
  assert.equal(first.id, repeated.id);
  assert.equal(first.refundMinor, 1000);
  const second = await requestCjReturn(owner, { ...request, lineIndex: 1 });
  const staff = String(new Types.ObjectId());
  const approve = (returnId: string) => reviewCjReturn(String(company), staff, { returnId, action: "APPROVE" });
  await assert.rejects(reviewCjReturn(staff, staff, { returnId: first.id, action: "APPROVE" }), { statusCode: 404 });
  await Promise.all([approve(first.id), approve(first.id)]);
  await assert.rejects(approve(second.id), /pending/);
  assert.equal(await tasks().countDocuments({ kind: "refund" }), 1);
  assert.equal((await listCjReturns(String(company))).length, 2);
  assert.equal((await listCjReturns(staff)).length, 0);
  const receipts: object[] = [];
  const keys: string[] = [];
  const refunds = {
    list: async () => ({ has_more: false, data: receipts }),
    create: async (params: object, options: { idempotencyKey: string }) => {
      keys.push(options.idempotencyKey);
      const receipt = { ...params, id: "re_cj_" + keys.length, currency: "usd", status: "succeeded" };
      receipts.push(receipt);
      if (keys.length === 1) return { ...receipt, status: "pending" };
      throw new Error("Lost response after successful refund");
    },
    retrieve: async () => receipts[0],
  };
  t.mock.method(stripeClient, "getStripe", () => ({
    paymentIntents: { retrieve: async () => ({
      id: intent, amount_received: 2100, currency: "usd", livemode: false, status: "succeeded", metadata: { orderId },
    }) }, refunds,
  }));
  await assert.rejects(refundCjReturn(first.id), DeferCjTask);
  await applyPaymentEvent({ id: "evt_cj_first_refund", type: "charge.refunded", livemode: false, data: { object: {
    payment_intent: intent, currency: "usd", amount: 2100, amount_refunded: 1000,
  } } });
  await refundCjReturn(first.id);
  await refundCjReturn(first.id);
  assert.equal((await read()).paymentStatus, "PARTIALLY_REFUNDED");
  await approve(second.id);
  await assert.rejects(refundCjReturn(second.id), /Lost response/);
  await refundCjReturn(second.id);
  assert.deepEqual(keys, [first.id, second.id].map(id => "highstyle-return-" + id));
  assert.equal((await read()).paymentStatus, "REFUNDED");
  assert.equal((await Transaction.findOne({ order: orderId }).orFail()).transactionStatus, "REFUNDED");
  assert.deepEqual((await customerCjReturns(owner, orderId)).map(row => row.status), ["REFUNDED", "REFUNDED"]);
  assert.equal((await Product.findById(products[0]._id).orFail()).stockQuantity, 4);
});
