import { test } from "node:test";
import assert from "node:assert/strict";
import { Types } from "mongoose";
import Customer = require("../Model/customerModel");
import Cart = require("../Model/cartModel");
import Order = require("../Model/orderModel");
import Product = require("../Model/physicalProductModel");
import Transaction = require("../Model/transactionModel");
import { createCheckout } from "../Services/checkout";
import { applyPaymentEvent } from "../Services/paymentSettlement";
import { receiptContent } from "../Services/receiptOutbox";
import { cardAmountMinor, walletBalanceMinor, walletRequest } from "../Services/wallet";
import { disposableDatabase } from "./helpers/database";
import { fakeSession, type CheckoutParams } from "./helpers/stripe";

test("wallet accepts integer USD cents only and keeps a payable card remainder", async () => {
  const minimum = { currency: "usd", amountMinor: 1250, walletMinor: 1200 };
  assert.equal(cardAmountMinor(minimum), 50);
  assert.equal(walletRequest(null, true), 0);
  assert.throws(() => walletRequest(1, true), { statusCode: 403 });
  for (const value of [-1, 0.1, NaN, Infinity, 2 ** 31]) {
    assert.throws(() => walletRequest(value, false), { statusCode: 400 });
  }
  for (const patch of [{ currency: "sar" }, { walletMinor: 1201 }, { walletMinor: -1 }, { amountMinor: 1250.1 }]) {
    assert.throws(() => cardAmountMinor({ ...minimum, ...patch }), { statusCode: 400 });
  }
  await assert.rejects(walletBalanceMinor({}), { statusCode: 401 });
  const receipt = receiptContent({ ...minimum, _id: "test", products: [] }, {});
  assert.match(receipt.text, /Wallet .*12\.00/);
  assert.match(receipt.html, /Card .*0\.50/);
});

test("split checkout reserves once, verifies the card amount and returns credit once on expiry or full refund", {
  skip: process.env.RUN_DB_TESTS !== "true" && "Requires an isolated replica set", timeout: 60000,
}, async t => {
  const env = { ...process.env };
  t.after(() => { process.env = env; });
  Object.assign(process.env, { PAYMENTS_ENABLED: "true", STRIPE_MODE: "test", FRONTEND_URL: "https://store.example" });
  t.after(await disposableDatabase());
  const customer = await Customer.create({
    firstname: "Test", lastname: "Customer", email: "wallet@example.invalid", password: "fixture", walletAvailableMinor: 500,
  });
  const context = { principalType: "customer", userId: String(customer._id), user: { _id: customer._id, email: customer.email } };
  const product = await Product.create({ title: "Test item", SKU: "TEST-WALLET", stockQuantity: 2, price: 10, company: new Types.ObjectId() });
  const cart = await Cart.create({
    userId: customer._id, totalAmount: 10,
    products: [{ ProductID: product._id, title: product.title, price: 10, quantity: 1, totalAmount: 10 }],
  });
  const args = {
    cartId: String(cart._id), walletMinor: 350, expectedTotalMinor: 1000,
    shippingAddress: { street: "Test Street", city: "Test", state: "Region", postalCode: "12345", country: "SE" },
  };
  const stripe = { checkout: { sessions: { create: async (params: CheckoutParams) => {
    const snapshot = fakeSession("cs_" + params.client_reference_id, params);
    assert.equal(snapshot.amount_total, 650);
    return snapshot;
  } } } };
  async function balances(available: number, held: number) {
    assert.equal(await walletBalanceMinor(context), available);
    const record = await Customer.findById(customer._id).select("+walletHeldMinor").lean().orFail();
    assert.equal(record.walletHeldMinor, held);
  }
  await assert.rejects(createCheckout({ ...args, expectedTotalMinor: 999 }, context, stripe), { statusCode: 409 });
  await assert.rejects(createCheckout({ ...args, walletMinor: 501 }, context, stripe), { statusCode: 409 });
  assert.equal(await Order.countDocuments(), 0);
  await balances(500, 0);

  const [first, repeated] = await Promise.all([createCheckout(args, context, stripe), createCheckout(args, context, stripe)]);
  assert.deepEqual(repeated, first);
  await assert.rejects(createCheckout({ ...args, walletMinor: 10 }, context, stripe), { statusCode: 409 });
  await balances(150, 350);
  function event(id: string, type: string, payload: object) {
    return applyPaymentEvent({ id: "evt_wallet_" + id, type, livemode: false, data: { object: { currency: "usd", ...payload } } });
  }
  function session(orderId: string) {
    return { id: "cs_" + orderId, metadata: { orderId, customerId: context.userId }, amount_total: 650 };
  }
  await event("expired", "checkout.session.expired", session(first.order));
  await event("expired_again", "checkout.session.expired", session(first.order));
  assert.equal((await Order.findById(first.order).orFail()).walletStatus, "RELEASED");
  await balances(500, 0);

  const paid = await createCheckout(args, context, stripe);
  const completed = { ...session(paid.order), payment_intent: "pi_wallet", payment_status: "paid" };
  await assert.rejects(event("wrong", "checkout.session.completed", { ...completed, amount_total: 1000 }), { statusCode: 400 });
  await balances(150, 350);
  await event("paid", "checkout.session.completed", completed);
  await event("paid_again", "checkout.session.completed", completed);
  await balances(150, 0);
  const ledger = await Transaction.findOne({ order: paid.order }).orFail();
  assert.equal(ledger.walletMinor, 350);
  assert.equal(ledger.amountMinor, 1000);
  const charge = { payment_intent: "pi_wallet", amount: 650 };
  await assert.rejects(event("excess", "charge.refunded", { ...charge, amount_refunded: 651 }), { statusCode: 400 });
  await event("partial", "charge.refunded", { ...charge, amount_refunded: 100 });
  assert.equal((await Order.findById(paid.order).orFail()).paymentStatus, "PARTIALLY_REFUNDED");
  await balances(150, 0);
  await Promise.all(["full", "full_again"].map(id => event(id, "charge.refunded", { ...charge, amount_refunded: 650 })));
  await event("delayed_partial", "charge.refunded", { ...charge, amount_refunded: 100 });
  await balances(500, 0);
  const adjusted = await Order.findById(paid.order).orFail();
  assert.equal(adjusted.walletStatus, "REFUNDED");
  assert.equal(adjusted.paymentStatus, "REFUNDED");
  assert.equal(adjusted.refundedAmountMinor, 1000);
});
