import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { bestOffer, netLineTotals } from "../Services/cartOffers";
import { calculateCart } from "../Services/catalogPricing";
import { readBag, syncBag } from "../Services/cartSnapshot";
import { createCheckout } from "../Services/checkout";
import { disposableDatabase } from "./helpers/database";
import { fakeSession, type CheckoutParams } from "./helpers/stripe";
import Product = require("../Model/physicalProductModel");
import Cart = require("../Model/cartModel");
import Order = require("../Model/orderModel");
import Coupon = require("../Model/couponModel");

const rule = { code: "TEN", discountType: "percentage", discountValue: 10, quantity: 3, restrictionProducts: [] };
const fixed = { ...rule, code: "FIXED", discountType: "fixed", discountValue: 3 };
const first = "a".repeat(24);
const second = "b".repeat(24);

test("auto offers rank by actual saving, break ties deterministically and enforce spend and product limits", () => {
  assert.deepEqual(bestOffer(3000, [first], [rule, fixed], []), { code: "FIXED", discountMinor: 300 });
  assert.equal(bestOffer(3005, [first], [fixed, rule], [])?.discountMinor, 301);
  assert.equal(bestOffer(349, [first], [fixed], []), null);
  assert.equal(bestOffer(400, [first], [{ ...fixed, minSpend: 4.01 }], []), null);
  assert.equal(bestOffer(401, [first], [{ ...rule, maxSpend: 4 }], []), null);
  assert.equal(bestOffer(9000, [first, second], [{ ...rule, restrictionProducts: [first] }], []), null);
  assert.equal(bestOffer(9000, [first], [{ ...rule, discountValue: 123 }], []), null);
});

test("global and per-customer caps include active reservations", () => {
  const used = [{ _id: "TEN", total: 2, personal: 1 }];
  for (const limit of [{ perCustomerLimit: 1 }, { quantity: 2 }, { usageLimit: 2 }]) {
    assert.equal(bestOffer(9000, [first], [{ ...rule, ...limit }], used), null);
  }
  assert.equal(bestOffer(9000, [first], [rule], used)?.code, rule.code);
});

test("allocation preserves every minor unit across free lines, multi-unit lines and the upper payment bound", () => {
  for (const totals of [[500, 300, 0, 100], [99_999_998, 1], [1, 1, 1, 1]]) {
    const gross = totals.reduce((sum, n) => sum + n, 0);
    for (const amount of [0, 1, gross - 1]) {
      const net = netLineTotals(totals, amount);
      assert.equal(net.reduce((sum, n) => sum + n, 0), gross - amount);
      assert.ok(net.every((value, i) => value >= 0 && value <= totals[i]));
    }
  }
  assert.throws(() => netLineTotals([100], 101));
});

test("delivery groups follow catalog ownership and isolate digital delivery", () => {
  const item = { _id: first, title: "Test", price: 2, company: "one", status: "Available", stockQuantity: 3 };
  const third = "c".repeat(24);
  const lines = [first, second, first, third].map(ProductID => ({ ProductID, quantity: 1 }));
  const priced = calculateCart(lines, [item, { ...item, _id: second, company: "two" }], [{ ...item, _id: third }]);
  assert.deepEqual(priced.products.map(product => product.fulfillmentGroup), [1, 2, 1, 0]);
});

test("offline edits replay once, foreign or stale changes fail, and the quoted discount reaches Stripe exactly once", {
  skip: process.env.RUN_DB_TESTS !== "true", timeout: 30_000,
}, async t => {
  t.after(await disposableDatabase());
  process.env.HIGHSTYLE_AUTOMATIC_COUPONS = "FIXED";
  process.env.PAYMENTS_ENABLED = "true";
  process.env.STRIPE_MODE = "test";
  process.env.FRONTEND_URL = "https://store.example";
  const user = new mongoose.Types.ObjectId();
  const customerId = String(user);
  const context = { userId: customerId, principalType: "customer", user: { _id: user, email: "cart@example.invalid" } };
  const item = await Product.create({ title: "Coat", SKU: "TEST-CART", tags: ["eta:SE:4"], price: 10, stockQuantity: 8, company: new mongoose.Types.ObjectId() });
  const cart = await Cart.create({ userId: user, totalAmount: 10,
    products: [{ ProductID: item._id, price: 10, title: item.title, quantity: 1, totalAmount: 10 }] });
  await Coupon.create({ ...fixed, discountValue: 3.01, quantity: 1, statusActive: true, name: "Trial",
    startDate: new Date(Date.now() - 10_000), endDate: new Date(Date.now() + 60_000) });
  const lineId = String(cart.products[0]._id);
  const draft = { cartId: String(cart._id), revision: cart.__v, changes: [{ lineId, quantity: 2 }] };
  await assert.rejects(syncBag(first, draft), { statusCode: 409 });
  await syncBag(customerId, draft);
  await syncBag(customerId, draft);
  await assert.rejects(syncBag(customerId, { ...draft, changes: [{ lineId, quantity: 3 }] }), { statusCode: 409 });
  const bag = await readBag(customerId);
  assert.ok(bag?.quoteKey);
  assert.equal(bag.totalAmount, 20);
  assert.deepEqual(bag.arrivals, [{ region: "SE", days: 4 }]);
  assert.equal(bag.offer?.discountMinor, 301);
  const provider = { checkout: { sessions: { create: async (params: CheckoutParams) => fakeSession("cs_cart_test", params) } } };
  const args = { customerId, cartId: bag.id, quoteKey: bag.quoteKey,
    shippingAddress: { street: "1 Main", city: "City", state: "Region", postalCode: "123", country: "SE" } };
  await assert.rejects(createCheckout({ ...args, quoteKey: "0".repeat(64) }, context, provider), { statusCode: 409 });
  const checkout = await createCheckout(args, context, provider);
  assert.deepEqual(await createCheckout(args, context, provider), checkout);
  const order = await Order.findById(checkout.order).orFail();
  assert.equal(order.amountMinor, 1699);
  assert.equal(order.sellerDays, 4);
  assert.equal(order.products[0].totalAmountMinor, 1699);
  assert.equal(order.appliedCouponCode, "FIXED");
  assert.equal((await readBag(customerId))?.offer, null);
});
