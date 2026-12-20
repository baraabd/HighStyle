import { test } from "node:test";
import assert from "node:assert/strict";
import { graphql } from "graphql";
import { connection } from "mongoose";
import Customer = require("../Model/customerModel");
import Company = require("../Model/companyModel");
import Product = require("../Model/physicalProductModel");
import Cart = require("../Model/cartModel");
import Order = require("../Model/orderModel");
import { buildSchema } from "../app";
import sales = require("../GraphQL/Resolver/salesResolver");
import { authorize } from "../Security/resolverPolicy";
import { COOKIES, type SessionWriter } from "../Security/session";
import { checkoutEmail, bindGuestCheckout } from "../Services/checkoutEmail";
import { beginGuestCheckout, claimGuestOrder, requestGuestUpgrade } from "../Services/guestCheckout";
import { createCheckout } from "../Services/checkout";
import { dispatchReceipts } from "../Services/receiptOutbox";
import { applyPaymentEvent } from "../Services/paymentSettlement";
import { authenticateUser } from "../Utilities/authUtils";
import { disposableDatabase } from "./helpers/database";
import { fakeSession, type CheckoutParams } from "./helpers/stripe";

const email = "guest@example.invalid";
const guestUser = { _id: "111111111111111111111111", isGuest: true };
const guest = { userId: guestUser._id, user: guestUser, principalType: "customer" };

test("guest scope excludes private customer features and prevents email overrides", async () => {
  for (const key of ["Query.walletBalanceMinor", "Mutation.writeReview", "Query.getFavourites", "Mutation.startGulfCheckout"]) {
    await assert.rejects(authorize(key, {}, guest), { statusCode: 403 });
  }
  await assert.rejects(authorize("Query.getCart", { userId: "222222222222222222222222" }, guest), { statusCode: 403 });
  await authorize("Mutation.startCartCheckout", { customerId: guest.userId }, guest);
  for (const operation of ["saveCartItem", "restoreCartItem", "deleteSavedItem"]) {
    await authorize("Mutation." + operation, {}, guest);
  }
  for (const invalid of ["", null, undefined, "a@invalid", "a@b.com, x@y.com", "z@a.com\r\nBcc: other@site.com"]) {
    assert.throws(() => checkoutEmail(guest, invalid), { statusCode: 400 });
  }
  assert.equal(checkoutEmail(guest, "  Guest@example.invalid "), email);
  assert.throws(() => checkoutEmail({ user: { email } }, "other@example.invalid"), { statusCode: 400 });
});

function browserSession() {
  let token = "";
  const res: SessionWriter["res"] = {
    cookie(name, value, options) {
      assert.equal(name, COOKIES.customer);
      assert.equal(options.httpOnly, true);
      token = value;
    },
  };
  return { res, current: () => authenticateUser(token) };
}

test("guest cart, verified payment, receipt and one-time activation preserve ownership and expire the guest session",
  { skip: !process.env.MONGODB_TEST_URI, timeout: 30000 }, async t => {
    process.env.JWT_SECRET = "guest-integration-test-only";
    process.env.FRONTEND_URL = "https://store.example";
    process.env.PAYMENTS_ENABLED = "true";
    process.env.STRIPE_MODE = "test";
    t.after(await disposableDatabase());
    const schema = await buildSchema();
    const browser = browserSession();
    const result = await graphql({ schema, source: "mutation { beginGuestCheckout { id email isGuest } }", contextValue: browser });
    assert.equal(result.errors, undefined);
    const context = await browser.current();
    assert.ok(context.userId);
    assert.equal(context.user.email, "");
    const customerId = context.userId;
    assert.equal((await Customer.findById(customerId).orFail()).isGuest, true);
    const company = await Company.create({ name: "Guest checkout test" });
    const product = await Product.create({ title: "Bag", SKU: "CI-GUEST", price: 12, discount: 0, stockQuantity: 3, company: company._id, status: "Available", images: [] });
    const line = { ProductID: product._id, quantity: 1, title: "Bag", price: 12, totalAmount: 12 };
    const cart = await Cart.create({
      userId: customerId, totalAmount: 24, products: [line, line], guestExpiresAt: new Date(Date.now() + 3600_000),
    });
    const saved = await graphql({
      schema, contextValue: context,
      source: "mutation Save($cart: ID!, $line: ID!) { saveCartItem(cartId: $cart, productId: $line) { totalAmount savedProducts { _id } } }",
      variableValues: { cart: String(cart._id), line: String(cart.products[1]._id) },
    });
    assert.equal(saved.errors, undefined);
    assert.equal((await Cart.findById(cart._id).orFail()).totalAmount, 12);
    const args = {
      customerId, cartId: String(cart._id), guestEmail: email, locale: "ar",
      recipientFirst: " نور ", recipientLast: "حسن",
      shippingAddress: { street: "High Street 1", unit: "شقة ٢٤", city: "Stockholm", state: "Stockholm", postalCode: "11122", country: "SE" },
    };
    const stripe = { checkout: { sessions: { create: async (params: CheckoutParams) => {
      assert.equal(params.customer_email, email);
      return fakeSession("cs_guest", params);
    } } } };
    await assert.rejects(createCheckout({ ...args, recipientFirst: " " }, context, stripe), { statusCode: 400 });
    const { order } = await createCheckout(args, context, stripe);
    await assert.rejects(createCheckout({ ...args, recipientLast: "Changed" }, context, stripe), { statusCode: 409 });
    const staffView = await sales.Query.getOrderById(null, { id: order });
    assert.equal(staffView?.user.firstname, "نور");
    assert.equal(staffView?.user.lastname, "حسن");
    assert.equal(staffView?.shippingAddress?.street, "High Street 1, #24");
    assert.equal((await Order.findById(order).orFail()).shippingAddress?.street, "High Street 1");
    const send = async (message: { to: string; text?: string }) => {
      assert.equal(message.to, email);
      const url = new URL(message.text?.split("\n").at(-1) ?? "");
      assert.equal(url.origin + url.pathname, "https://store.example/ar/page/account/claim");
      assert.equal(url.search, "");
      token = url.hash.slice(1);
    };
    let token = "";
    await assert.rejects(requestGuestUpgrade(context, order, "ar", send), { statusCode: 404 });
    assert.equal(token, "");
    await assert.rejects(connection.transaction(async session => {
      await bindGuestCheckout(customerId, "changed@example.invalid", session);
    }), { statusCode: 409 });
    await applyPaymentEvent({ id: "evt_ci_guest", type: "checkout.session.completed", livemode: false, data: { object: {
      id: "cs_guest", payment_status: "paid", payment_intent: "pi_guest", amount_total: 1200, currency: "usd",
      metadata: { orderId: order, customerId },
    } } });
    assert.equal(await dispatchReceipts({ sendMail: async message => assert.equal(message.to, email) }), 1);
    const retained = await Cart.findById(cart._id).orFail();
    assert.equal(retained.products.length, 0);
    assert.equal(retained.savedProducts.length, 1);
    assert.ok(retained.guestExpiresAt);
    const other = browserSession();
    await beginGuestCheckout(other);
    await assert.rejects(requestGuestUpgrade(await other.current(), order, "en", send), { statusCode: 404 });
    await assert.rejects(requestGuestUpgrade(context, order, "ar", async () => { throw Error("offline"); }), { statusCode: 503 });
    assert.equal((await Customer.findById(customerId).select("+claimDigest").orFail()).claimDigest, undefined);
    await requestGuestUpgrade(context, order, "ar", send);
    assert.match(token, /^[a-f0-9]{64}$/);
    const pending = await Customer.findById(customerId).select("+claimDigest").orFail();
    assert.ok(pending.claimDigest && pending.claimDigest !== token);
    assert.equal(pending.abandonedAt, undefined);
    await assert.rejects(requestGuestUpgrade(context, order, "ar", send), { statusCode: 429 });
    await assert.rejects(claimGuestOrder({ ...other, ...await other.current() }, token), { statusCode: 400 });
    const activated = browserSession();
    await Customer.updateOne({ _id: customerId }, { $set: { claimExpiresAt: new Date(0) }, $unset: { claimRequestedAt: 1 } });
    await assert.rejects(claimGuestOrder(activated, token), { statusCode: 400 });
    await requestGuestUpgrade(context, order, "ar", send);
    const claims = await Promise.allSettled([claimGuestOrder(activated, token), claimGuestOrder(activated, token)]);
    assert.equal(claims.filter(claim => claim.status === "fulfilled").length, 1);
    assert.equal((await browser.current()).userId, null);
    assert.equal((await activated.current()).user?.email, email);
    assert.equal((await Customer.findById(customerId).orFail()).firstname, "نور");
    const claimedCart = await Cart.findById(cart._id).orFail();
    assert.equal(claimedCart.guestExpiresAt, undefined);
    assert.equal(claimedCart.savedProducts.length, 1);
    assert.equal(String((await Order.findById(order).orFail()).customer), customerId);
    await assert.rejects(claimGuestOrder(activated, token), { statusCode: 400 });
  });
