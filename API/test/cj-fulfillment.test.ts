import { provider } from "./helpers/cj";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { Types } from "mongoose";
import { MAX_CART_LINES } from "../Services/catalogPricing";
import { CJ_MAX_VARIANTS } from "../shared/cjCountries.js";
import { CjApiError } from "../Cj/client";
import { initializeControl, changePause } from "../Cj/control";
import { fulfillOrder, fulfillmentOverview, ensureFulfillmentIndexes, simulateOrder, dueReconciliations } from "../Cj/fulfillment";
import { sandboxOrder, nextStep, supplierStage } from "../Cj/fulfillmentPolicy";
import { ledger } from "../Cj/fulfillmentLedger";
import { handleTracking, reconcileOrder } from "../Cj/tracking";
import { DeferCjTask } from "../Cj/tasks";
import PaymentEvent = require("../Model/paymentEventModel");
import Transaction = require("../Model/transactionModel");
import Order = require("../Model/orderModel");
import sales = require("../GraphQL/Resolver/salesResolver");
import { readTracking } from "../Services/orderTracking";
import { disposableDatabase } from "./helpers/database";

const company = new Types.ObjectId().toHexString();
const other = new Types.ObjectId().toHexString();
const line = { cjCompanyId: company, cjVid: "VID-A", cjCountryCode: "PL", productType: "PHYSICAL", quantity: 2 } as const;

test("sandbox snapshots use only synthetic recipients, retained variants and a single EU warehouse", () => {
  const purchase = sandboxOrder(other, company, "Sweden", [line, { ...line, quantity: 1, title: "private" }]);
  assert.equal(purchase.shippingCountryCode, "SE");
  assert.equal(purchase.fromCountryCode, "PL");
  assert.deepEqual(purchase.products, [{ vid: line.cjVid, quantity: 3 }]);
  assert.equal(purchase.orderNumber, "HS-" + other);
  assert.doesNotMatch(JSON.stringify(purchase), /private/);
  for (const replacement of [
    { cjCompanyId: other }, { cjVid: "" }, { cjCountryCode: "CN" }, { cjCountryCode: "FR" },
    { productType: "DIGITAL" }, { quantity: -1 }, { quantity: 1.5 },
  ]) assert.throws(() => sandboxOrder(other, company, "SE", [line, { ...line, ...replacement }]), CjApiError);
  assert.throws(() => sandboxOrder(other, company, "unknown", [line]), CjApiError);
});

test("dispatch counts distinct variants after merging repeated additions, keeping the cart line cap", () => {
  const snapshot = (items: unknown[]) => sandboxOrder(other, company, "SE", items).products;
  const repeated = Array.from({ length: MAX_CART_LINES }, () => line);
  assert.deepEqual(snapshot(repeated), [{ vid: line.cjVid, quantity: line.quantity * MAX_CART_LINES }]);
  assert.throws(() => snapshot([...repeated, line]), CjApiError);
  const variants = Array.from({ length: CJ_MAX_VARIANTS }, (_, i) => ({ ...line, cjVid: "VID-" + i }));
  const items = snapshot([...variants, variants[0]]);
  assert.equal(items.length, CJ_MAX_VARIANTS);
  assert.equal(items[0].quantity, 2 * line.quantity);
  assert.throws(() => snapshot([...variants, line]), /distinct CJ variants/);
});

test("supplier sub-status differentiates payment and preparation, with one-way sandbox steps", () => {
  assert.equal(supplierStage({ orderStatus: "CREATED" }), "UNPAID");
  assert.equal(supplierStage({ orderStatus: "IN_CART" }), "UNPAID");
  const stages = (["PENDING", "PROCESSING"] as const).map(subStatus => supplierStage({ orderStatus: "UNSHIPPED", subStatus }));
  assert.deepEqual([...stages.map(nextStep), nextStep("SHIPPED"), nextStep("DELIVERED")], [400, 500, 600, 700]);
  assert.throws(() => nextStep("CLOSED"), CjApiError);
  assert.throws(() => supplierStage({ orderStatus: "UNSHIPPED" }), CjApiError);
  assert.throws(() => supplierStage({ orderStatus: "UNKNOWN" }), CjApiError);
});

async function checkout() {
  const _id = new Types.ObjectId();
  const customer = new Types.ObjectId();
  const id = String(_id);
  const paymentIntentId = "pi_" + id;
  const transaction = await Transaction.create({
    order: _id, user: customer, transactionId: paymentIntentId, paymentGateway: "Stripe",
    transactionStatus: "SUCCESSFUL", transactionAmount: 25, amountMinor: 2500, currency: "usd",
  });
  await Order.create({
    _id, customer, paymentIntentId, transaction: transaction._id, cjCompanyId: company, checkoutLive: false,
    paymentProvider: "STRIPE", paymentStatus: "PAID", amountMinor: 2500, inventoryStatus: "COMMITTED",
    products: [line], shippingAddress: { country: "SE", city: "Private", street: "Not shared" },
  });
  await PaymentEvent.create({ _id: "evt_" + id, order: _id, type: "checkout.session.completed" });
  return id;
}

test("isolated CJ dispatch, denial, recovery and customer checkpoints", {
  skip: process.env.RUN_DB_TESTS !== "true" && "Requires an isolated replica set",
}, async t => {
  t.after(await disposableDatabase());
  process.env.CJ_ENABLED = "true";
  process.env.CJ_COMPANY_ID = company;
  process.env.STRIPE_MODE = "test";
  process.env.LIVE_PAYMENTS_APPROVED = "false";
  await initializeControl(company);
  await ensureFulfillmentIndexes();
  const { dispatch } = ledger();

  await t.test("unpaid, live, disputed, refunded or unverified orders never reach the supplier", async () => {
    const id = await checkout();
    const { client, writes } = provider(id);
    for (const patch of [
      { paymentLive: true }, { checkoutLive: true }, { paymentStatus: "PENDING" }, { disputedAt: new Date() },
      { refundedAmountMinor: 100 }, { inventoryStatus: "RELEASED" },
    ]) {
      const previous = await Order.findByIdAndUpdate(id, { $set: patch }).lean();
      assert.ok(previous);
      await assert.rejects(fulfillOrder(client, id), CjApiError);
      await Order.replaceOne({ _id: id }, previous);
    }
    await PaymentEvent.deleteOne({ order: id });
    await assert.rejects(fulfillOrder(client, id), /confirmation/);
    assert.deepEqual(writes, []);
  });

  await t.test("concurrent job replay creates once, tracking never implies delivery or rolls back", async () => {
    const id = await checkout();
    const { client, state, writes } = provider(id);
    await Promise.all(Array.from({ length: 5 }, () => fulfillOrder(client, id)));
    assert.deepEqual(writes, ["/shopping/order/createOrderV2"]);
    const order = await dispatch.findOne({ _id: id });
    assert.equal(order?.status, "UNPAID");
    assert.equal(order?.attempts.length, 1);
    assert.deepEqual((await fulfillmentOverview(other)).orders, []);
    await assert.rejects(simulateOrder(client, other, id, "PAY", undefined, randomUUID()), CjApiError);
    await assert.rejects(simulateOrder(client, company, id, "PAY", undefined, randomUUID(), "PENDING"), CjApiError);
    await assert.rejects(sales.Mutation.updateOrderStatus(null, { orderId: id, orderStatus: "SHIPPED", paymentStatus: "PAID" }), { statusCode: 409 });
    const run = (action: "PAY" | "ADVANCE" | "TRACK", key = randomUUID(), number?: string) =>
      simulateOrder(client, company, id, action, number, key);
    await run("PAY");
    await run("TRACK", randomUUID(), "cj-12345");
    assert.equal((await readTracking(id)).stage, "LABEL_CREATED");
    const step = randomUUID();
    await run("ADVANCE", step);
    await run("ADVANCE", step);
    assert.equal((await dispatch.findOne({ _id: id }))?.status, "PROCESSING");
    await run("ADVANCE");
    assert.equal((await readTracking(id)).stage, "IN_TRANSIT");
    state.isSandbox = 0;
    await assert.rejects(reconcileOrder(client, id), CjApiError);
    assert.equal((await dispatch.findOne({ _id: id }))?.status, "REVIEW");
    state.isSandbox = 1;
    state.orderStatus = "UNPAID";
    await handleTracking(client, { orderId: state.orderId, storeOrderNumbers: [state.orderNum], orderStatus: "DELIVERED" });
    assert.equal((await readTracking(id)).stage, "IN_TRANSIT");
    state.orderStatus = "SHIPPED";
    await reconcileOrder(client, id);
    await run("ADVANCE");
    const view = await readTracking(id);
    assert.equal(view.stage, "DELIVERED");
    assert.equal(view.shipments[0].trackingNumber, "CJ-12345");
    await handleTracking(client, { cjOrderId: state.orderId, orderNumber: state.orderNum });
    await run("ADVANCE");
    assert.deepEqual((await readTracking(id)).events, view.events);
    assert.equal((await dispatch.findOne({ _id: id }))?.status, "CLOSED");
  });

  await t.test("expired SENDING leases only reconcile and never blindly resubmit", async () => {
    const id = await checkout();
    const service = provider(id);
    await dispatch.insertOne({
      _id: id, orderNumber: service.state.orderNum, company, status: "SENDING", quantity: 2,
      revision: 1, checks: 0, attemptNo: 1, attempts: [], updatedAt: new Date(), nextCheckAt: new Date(0),
    });
    service.absent(true);
    for (let check = 0; check < 5; check++) await reconcileOrder(service.client, id);
    const review = await dispatch.findOne({ _id: id });
    assert.equal(review?.status, "REVIEW");
    assert.equal(review?.attempts.length, 1);
    service.absent(false);
    await fulfillOrder(service.client, id);
    await handleTracking(service.client, { orderNumber: service.state.orderNum });
    assert.equal((await dispatch.findOne({ _id: id }))?.cjOrderId, service.state.orderId);
    assert.equal(service.writes.length, 0);
  });

  await t.test("pause at the final send boundary consumes neither a request nor an attempt", async () => {
    const id = await checkout();
    const service = provider(id);
    const pause = async (paused: boolean) => {
      await changePause({ actor: other, source: "ADMIN", reason: "Sandbox pause test", paused });
    };
    service.hook(() => pause(true));
    await assert.rejects(fulfillOrder(service.client, id), DeferCjTask);
    assert.equal((await dispatch.findOne({ _id: id }))?.attemptNo, 0);
    assert.deepEqual(service.writes, []);
    await pause(false);
    service.hook();
    await fulfillOrder(service.client, id);
    assert.equal((await dispatch.findOne({ _id: id }))?.attemptNo, 1);
  });

  await t.test("429 allows a retry, but a lost POST acknowledgement can only produce GETs", async () => {
    const id = await checkout();
    const service = provider(id);
    service.failure(new CjApiError("secret", 429, 1600200, true));
    await assert.rejects(fulfillOrder(service.client, id), { isTransient: true });
    service.failure(new CjApiError("secret", 503, undefined, false, true));
    await assert.rejects(fulfillOrder(service.client, id), { ambiguous: true });
    service.failure();
    service.absent(true);
    await fulfillOrder(service.client, id);
    assert.equal((await dispatch.findOne({ _id: id }))?.status, "RECONCILING");
    await dispatch.updateOne({ _id: id }, { $set: { nextCheckAt: new Date(0) } });
    assert.ok((await dueReconciliations()).includes(id));
    service.absent(false);
    await reconcileOrder(service.client, id);
    assert.equal((await dispatch.findOne({ _id: id }))?.status, "UNPAID");
    assert.equal(service.writes.length, 2);
    assert.doesNotMatch(JSON.stringify(await fulfillmentOverview(company)), /secret|Not shared/);
  });
});
