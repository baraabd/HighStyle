import { randomUUID } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { Types } from "mongoose";
import Customer = require("../Model/customerModel");
import Cart = require("../Model/cartModel");
import Product = require("../Model/physicalProductModel");
import Order = require("../Model/orderModel");
import { eligibleForGrace, graceDeadline } from "../Services/gracePolicy";
import { addOrderItem, cancelPaidOrder, editOrderAddress } from "../Services/orderGrace";
import { processGraceRefunds, type RefundClient } from "../Services/graceRefunds";
import { changeTracking, readTracking } from "../Services/orderTracking";
import { applyPaymentEvent } from "../Services/paymentSettlement";
import { createCheckout } from "../Services/checkout";
import { disposableDatabase } from "./helpers/database";
import { fakeSession, type CheckoutParams } from "./helpers/stripe";

test("grace applies only to physical store orders and lasts twenty minutes", () => {
  assert.equal(graceDeadline(1000).getTime(), 1_201_000);
  const products = [{ productType: "PHYSICAL" }];
  assert.equal(eligibleForGrace(new Order({ products })), true);
  assert.equal(eligibleForGrace(new Order({ products, bgOrderId: 99 })), false);
  assert.equal(eligibleForGrace(new Order({ products: [...products, { productType: "DIGITAL" }] })), false);
  assert.equal(eligibleForGrace(new Order()), false);
});

const address = { street: "Station Road 5", city: "Stockholm", state: "Stockholm", country: "SE", postalCode: "11122" };

test("paid grace changes preserve charge, stock and refund invariants under replay", {
  skip: process.env.RUN_DB_TESTS !== "true", timeout: 60000,
}, async t => {
  const previous = { ...process.env };
  Object.assign(process.env, {
    PAYMENTS_ENABLED: "true", STRIPE_MODE: "test", FRONTEND_URL: "https://store.example",
    INVOICE_ISSUER_NAME: "Store", INVOICE_ISSUER_ADDRESS: "Test", INVOICE_ISSUER_TAX_ID: "TEST",
  });
  const dispose = await disposableDatabase();
  t.after(async () => { await dispose(); process.env = previous; });

  const user = await Customer.create({
    firstname: "Test", lastname: "Customer", email: "grace@example.invalid", password: "fixture-test",
    walletAvailableMinor: 400,
  });
  const context = { userId: String(user._id), principalType: "customer", user: { _id: user._id, email: user.email } };
  const id = new Types.ObjectId();
  const foreign = { userId: String(id), principalType: "customer", user: { _id: id } };
  const sku = await Product.create({
    title: "Test coat", SKU: "GRACE", company: new Types.ObjectId(), price: 10, stockQuantity: 10,
    warrantyMonths: 6, manualText: "Care instructions",
  });
  const cart = await Cart.create({
    userId: user._id, totalAmount: 20,
    products: [{ ProductID: sku._id, title: sku.title, price: 10, quantity: 2, totalAmount: 20 }],
  });
  const stripe = { checkout: { sessions: {
    create: async (params: CheckoutParams) => fakeSession("cs_grace_" + params.client_reference_id, params),
  } } };
  const { order } = await createCheckout({
    cartId: String(cart._id), shippingAddress: address, walletMinor: 400,
  }, context, stripe);
  const paid = { id: "evt_grace_paid", type: "checkout.session.completed", livemode: false, data: { object: {
    id: "cs_grace_" + order, amount_total: 1600, currency: "usd", payment_status: "paid",
    payment_intent: "pi_grace_paid", metadata: { orderId: order, customerId: context.userId },
  } } };
  await assert.rejects(editOrderAddress(order, address, context), { statusCode: 409 });
  await applyPaymentEvent(paid);
  const initial = await Order.findById(order).orFail();
  assert.ok(initial.editUntil && initial.editUntil.getTime() > Date.now());
  assert.equal((await readTracking(order, context.userId)).stage, "PLACED");
  await assert.rejects(changeTracking(order, 0, { windows: [] }), { statusCode: 409 });
  await assert.rejects(editOrderAddress(order, address, foreign), { statusCode: 409 });
  await assert.rejects(cancelPaidOrder(order, foreign), { statusCode: 409 });
  await assert.rejects(editOrderAddress(order, { ...address, postalCode: "X" }, context), { statusCode: 400 });
  const edited = await editOrderAddress(order, { ...address, street: "Dock Road 4" }, context);
  assert.equal(edited.shippingAddress?.street, "Dock Road 4");
  assert.equal(edited.deliveryRevision, 1);
  assert.deepEqual(edited.editUntil, initial.editUntil);

  const item = { orderId: order, productId: String(sku._id), expectedUnitMinor: 1000, requestKey: randomUUID(), quantity: 1 };
  await assert.rejects(addOrderItem({ ...item, expectedUnitMinor: 5 }, context, stripe), { statusCode: 409 });
  await assert.rejects(addOrderItem(item, foreign, stripe), { statusCode: 409 });
  const addition = await addOrderItem(item, context, stripe);
  assert.deepEqual(await addOrderItem(item, context, stripe), addition);
  await assert.rejects(addOrderItem({ ...item, quantity: 3 }, context, stripe), { statusCode: 409 });
  await assert.rejects(addOrderItem({ ...item, requestKey: randomUUID() }, context, stripe), { statusCode: 409 });
  const child = await Order.findById(addition.order).orFail();
  assert.equal(String(child.parentOrder), order);
  assert.equal(child.shippingAddress?.street, "Dock Road 4");
  assert.equal(child.amountMinor, 1000);
  for (const purchase of [initial, child]) {
    assert.equal(purchase.invoiceIssuer?.name, "Store");
    assert.equal(purchase.products[0].warrantyMonths, 6);
    assert.equal(purchase.products[0].hasManual, true);
  }
  assert.equal((await Order.findById(order).orFail()).amountMinor, 2000);
  assert.equal((await Product.findById(sku._id).orFail()).reservedQuantity, 1);
  await applyPaymentEvent({ ...paid, id: "evt_grace_extra", data: { object: {
    ...paid.data.object, id: child.checkoutSessionId, amount_total: 1000, payment_intent: "pi_grace_extra",
    metadata: { orderId: addition.order, customerId: context.userId },
  } } });
  await Order.updateOne({ _id: child._id }, { $set: { editUntil: new Date(0) } });
  await assert.rejects(editOrderAddress(child._id, address, context), { statusCode: 409 });
  await assert.rejects(cancelPaidOrder(child._id, context), { statusCode: 409 });

  process.env.PAYMENTS_ENABLED = "false";
  await assert.rejects(cancelPaidOrder(order, context), { statusCode: 503 });
  process.env.PAYMENTS_ENABLED = "true";
  const accepted = await Promise.all([cancelPaidOrder(order, context), cancelPaidOrder(order, context)]);
  assert.ok(accepted[0].cancellationRequestedAt);
  assert.equal(accepted[0].canceledAt, undefined);
  assert.equal(accepted[0].deliveryRevision, 2);
  assert.deepEqual(accepted[1].cancellationRequestedAt, accepted[0].cancellationRequestedAt);
  await assert.rejects(editOrderAddress(order, address, context), { statusCode: 409 });
  await assert.rejects(addOrderItem({ ...item, requestKey: randomUUID() }, context, stripe), { statusCode: 409 });
  const refund = { id: "re_grace", currency: "usd", amount: 1600, payment_intent: "pi_grace_paid" };
  const keys: string[] = [];
  const client: RefundClient = { refunds: {
    async create(params, options) {
      keys.push(options.idempotencyKey);
      assert.equal(params.amount, 1600);
      assert.equal(params.payment_intent, refund.payment_intent);
      return { ...refund, status: "pending" };
    },
    async retrieve(refundId) {
      assert.equal(refundId, refund.id);
      return { ...refund, status: "succeeded" };
    },
  } };
  await Promise.all([processGraceRefunds(1, client), processGraceRefunds(1, client)]);
  assert.deepEqual(keys, ["highstyle-cancel-" + order]);
  assert.equal((await Product.findById(sku._id).orFail()).stockQuantity, 7);
  await Order.updateOne({ _id: order }, { $set: { cancellationRetryAt: new Date(0) } });
  await processGraceRefunds(1, client);
  const confirmed = await Order.findById(order).orFail();
  assert.ok(confirmed.canceledAt);
  const tracking = await readTracking(order, context.userId);
  assert.deepEqual(tracking.events.map(event => event.stage), ["PLACED", "CANCELED"]);
  assert.equal(tracking.events.at(-1)?.at, confirmed.canceledAt.toISOString());
  await applyPaymentEvent({ id: "evt_grace_replayed", type: "charge.refunded", livemode: false,
    data: { object: { ...refund, amount_refunded: 1600 } } });
  const canceled = await cancelPaidOrder(order, context);
  assert.equal(canceled.orderStatus, "CANCELED");
  assert.deepEqual(canceled.canceledAt, confirmed.canceledAt);
  assert.equal(canceled.paymentStatus, "REFUNDED");
  assert.equal(canceled.refundedAmountMinor, 2000);
  assert.equal(canceled.inventoryStatus, "RELEASED");
  assert.equal((await Product.findById(sku._id).orFail()).stockQuantity, 9);
  assert.equal((await Customer.findById(user._id).select("+walletAvailableMinor").orFail()).walletAvailableMinor, 400);
});
