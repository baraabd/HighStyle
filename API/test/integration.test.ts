import { createHash } from "node:crypto";
import { fakeSession, type CheckoutCall, type CheckoutOptions, type CheckoutParams, type FakeSession } from "./helpers/stripe";
import { disposableDatabase } from "./helpers/database";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
process.env.NODE_ENV = "test";
const secret = "integration-tests-only-not-a-deployment-key";
process.env.JWT_SECRET = secret;
process.env.PAYMENTS_ENABLED = "true";
process.env.STRIPE_MODE = "test";
process.env.FRONTEND_URL = "https://store.example";
const uri = process.env.MONGODB_TEST_URI;
if (process.env.RUN_DB_TESTS === "true" && !uri) throw new Error("MONGODB_TEST_URI is required by the integration gate");
if (uri) {
  const parsed = new URL(uri);
  if (!["127.0.0.1", "localhost"].includes(parsed.hostname) || parsed.pathname !== "/highstyle_ci") throw new Error("Refusing to reset anything except a loopback highstyle_ci test database");
}
import Company = require("../Model/companyModel");
import Customer = require("../Model/customerModel");
import User = require("../Model/userModel");
import Product = require("../Model/physicalProductModel");
import Cart = require("../Model/cartModel");
import Order = require("../Model/orderModel");
import Transaction = require("../Model/transactionModel");
import PaymentEvent = require("../Model/paymentEventModel");
import ReceiptOutbox = require("../Model/receiptOutboxModel");
import Notification = require("../Model/notificationModel");
import Permission = require("../Model/permissionModel");
import { authenticateUser } from "../Utilities/authUtils";
import { createCheckout } from "../Services/checkout";
import { applyPaymentEvent } from "../Services/paymentSettlement";
import { cancelCheckout, reconcileReservations } from "../Services/reservationReconciliation";
import { availableQuantity } from "../Services/inventory";
import { dispatchReceipts } from "../Services/receiptOutbox";
type Entity = { _id: mongoose.Types.ObjectId };
type Resolver<Result = unknown> = (root: null, input: object, context: object) => Promise<Result>;
type CatalogPage = { total: number; totalPages: number; products: (Entity & { company: mongoose.Types.ObjectId })[] };
type CartSnapshot = Entity & { totalAmount: number; products: (Entity & { title: string })[] };
const resolvers: {
  Query: {
    getCart: Resolver; GetMyOrder: Resolver<Entity[]>; getAllOrders: Resolver;
    userlist: Resolver<{ email: string }[]>; userById: Resolver;
    physicalProducts: Resolver<CatalogPage>; merchantPhysicalProducts: Resolver<CatalogPage>;
    merchantProductAiEnabled: Resolver<boolean>;
  };
  Mutation: {
    createCart: Resolver<CartSnapshot>; updateCart: Resolver; deleteCart: Resolver;
    saveCartItem: Resolver; restoreCartItem: Resolver; deleteSavedItem: Resolver;
    addToFavourite: Resolver; writeReview: Resolver; resetPassword: Resolver;
    updateOrderStatus: Resolver; updateTransactionStatus: Resolver;
    updatePhysicalProduct: Resolver; deletePhysicalProduct: Resolver; suggestPhysicalProduct: Resolver;
  };
} = require("../GraphQL/Resolver");

async function identity(claims: { userId: string } | { customerId: string }) {
  const identity = await authenticateUser(jwt.sign(claims, secret, { expiresIn: "1h" }));
  assert.ok(identity.userId && identity.user);
  return identity;
}
type Principal = Awaited<ReturnType<typeof identity>>;
const dbtest = (name: string, fn: import("node:test").TestFn) => test(name, { skip: !uri, timeout: 30000 }, fn);
let store: Entity;
let otherStore: Entity;
let product: Entity & { title: string };
let admin: Principal;
let otherAdmin: Principal;
let sequence = 0;
const address = { street: "Test Street", city: "Test City", state: "Test State", postalCode: "12345", country: "SE" };

let dispose: (() => Promise<void>) | undefined;
before(async () => {
  if (!uri) return;
  dispose = await disposableDatabase();
  store = await Company.create({ name: "CI store A" });
  otherStore = await Company.create({ name: "CI store B" });
  product = await Product.create({ title: "Catalog <item>", SKU: "CI-ITEM", price: 12.34, discount: 0, stockQuantity: 100, company: store._id, status: "Available", images: [] });
  const password = await bcrypt.hash("ci-only-long-password", 10);
  const makeAdmin = async (email: string, company: mongoose.Types.ObjectId) => {
    const user = await User.create({ email, company, firstname: "CI", lastname: "Admin", password, role: "Admin", permissions: [] });
    return identity({ userId: String(user._id) });
  };
  admin = await makeAdmin("admin-a@example.invalid", store._id);
  otherAdmin = await makeAdmin("admin-b@example.invalid", otherStore._id);
  process.env.PLATFORM_ADMIN_IDS = admin.userId;
});
after(async () => { await dispose?.(); });

async function makeCustomer() {
  const user = await Customer.create({ firstname: "CI", lastname: "Customer", email: `customer-${++sequence}@example.invalid`, password: "not-used-for-login-in-this-fixture" });
  return identity({ customerId: String(user._id) });
}
async function makeCart(context: Principal, quantity = 2) {
  return resolvers.Mutation.createCart(null, { input: { userId: context.userId, totalAmount: 0.01, products: [{ ProductID: String(product._id), title: "Forged", price: 0.01, totalAmount: 0.01, quantity }] } }, context);
}
async function fixture() {
  const context = await makeCustomer();
  const cart = await makeCart(context);
  const calls: CheckoutCall[] = [];
  const stripe = { checkout: { sessions: { create: async (params: CheckoutParams, options: CheckoutOptions) => {
    calls.push({ params, options });
    return fakeSession("cs_ci_" + cart._id, params);
  } } } };
  const args = { customerId: context.userId, cartId: String(cart._id), shippingAddress: address, locale: "en" };
  const result = await createCheckout(args, context, stripe);
  const order = await Order.findById(result.order).orFail();
  assert.ok(order.amountMinor);
  const event = { id: `evt_ci_${++sequence}`, type: "checkout.session.completed", livemode: false, data: { object: {
    id: order.checkoutSessionId, amount_total: order.amountMinor, currency: order.currency, payment_status: "paid", payment_intent: `pi_ci_${order._id}`,
    metadata: { orderId: String(order._id), customerId: context.userId, userEmail: "attacker@example.invalid" },
  } } };
  return { context, cart, calls, stripe, args, result, order, event };
}

// Each test uses actual MongoDB collections, indexes and multi-document transactions.
dbtest("customer isolation protects cart, orders, favourites and reviews", async () => {
  const a = await makeCustomer(); const b = await makeCustomer(); const cart = await makeCart(a);
  assert.equal(cart.totalAmount, 24.68);
  assert.equal(cart.products[0].title, product.title);
  const forbidden = [
    () => resolvers.Query.getCart(null, { userId: a.userId }, b),
    () => resolvers.Query.GetMyOrder(null, { customerId: a.userId }, b),
    () => resolvers.Mutation.updateCart(null, { cartId: String(cart._id), productId: String(cart.products[0]._id), newQuantity: 1 }, b),
    () => resolvers.Mutation.deleteCart(null, { cartId: String(cart._id), productId: String(cart.products[0]._id) }, b),
    ...(["saveCartItem", "restoreCartItem", "deleteSavedItem"] as const).map(operation =>
      () => resolvers.Mutation[operation](null, { cartId: String(cart._id), productId: String(cart.products[0]._id) }, b)),
    () => resolvers.Mutation.addToFavourite(null, { userId: a.userId, productId: String(product._id), productType: "PhysicalProduct" }, b),
    () => resolvers.Mutation.writeReview(null, { userId: a.userId, productId: String(product._id), rating: 5, comment: "Forged" }, b),
  ];
  for (const action of forbidden) await assert.rejects(action(), { statusCode: 403 });
  assert.equal((await Cart.findById(cart._id).orFail()).totalAmount, 24.68);
});
dbtest("company-scoped reads and writes prevent cross-tenant user and product access", async () => {
  await User.create({ firstname: "Worker", lastname: "A", email: "worker-a@example.invalid", password: "fixture", company: store._id, role: "User" });
  await User.create({ firstname: "Worker", lastname: "B", email: "worker-b@example.invalid", password: "fixture", company: otherStore._id, role: "User" });
  const users = await resolvers.Query.userlist(null, {}, admin);
  assert.equal(users.length, 1);
  assert.equal(users[0].email, "worker-a@example.invalid");
  await assert.rejects(resolvers.Query.userById(null, { userId: admin.userId }, otherAdmin), { statusCode: 404 });
  await assert.rejects(resolvers.Mutation.updatePhysicalProduct(null, { id: String(product._id), input: { price: 0.01 } }, otherAdmin), { statusCode: 404 });
  assert.equal((await Product.findById(product._id).orFail()).price, 12.34);
});
dbtest("checkout is server-priced, snapshots the order, and reuses the same idempotent session", async () => {
  const f = await fixture();
  assert.equal(f.order.amountMinor, 2468);
  assert.equal(f.order.products[0].unitAmountMinor, 1234);
  assert.equal(f.calls[0].params.line_items[0].price_data.unit_amount, 1234);
  assert.equal(f.calls[0].params.line_items[0].quantity, 2);
  assert.deepEqual(f.calls[0].params.allowed_payment_method_types, ["card"]);
  assert.equal(Object.hasOwn(f.calls[0].params, "payment_method_types"), false);
  assert.equal(f.calls[0].params.success_url, `https://store.example/en/page/order-success?order_id=${f.order._id}`);
  assert.equal(f.calls[0].options.idempotencyKey, `highstyle-checkout-${f.order._id}`);
  assert.deepEqual(await createCheckout(f.args, f.context, f.stripe), f.result);
  assert.equal(f.calls.length, 1);
});
dbtest("checkout reprices legacy tampered cart totals directly from the catalog", async () => {
  const context = await makeCustomer(); const cart = await makeCart(context);
  await Cart.updateOne({ _id: cart._id }, { $set: { totalAmount: 0.01, "products.0.price": 0.01, "products.0.totalAmount": 0.01 } });
  let amount: number | undefined;
  await createCheckout({ customerId: context.userId, cartId: String(cart._id), shippingAddress: address }, context, { checkout: { sessions: { create: async (params: CheckoutParams) => {
    const session = fakeSession("cs_ci_" + cart._id, params);
    amount = session.amount_total;
    return session;
  } } } });
  assert.equal(amount, 2468);
});
dbtest("payment activation is fail-closed and creates no order when disabled", async () => {
  const context = await makeCustomer(); const cart = await makeCart(context); const count = await Order.countDocuments();
  process.env.PAYMENTS_ENABLED = "false";
  try { await assert.rejects(createCheckout({ customerId: context.userId, cartId: String(cart._id), shippingAddress: address }, context), { statusCode: 503 }); }
  finally { process.env.PAYMENTS_ENABLED = "true"; }
  assert.equal(await Order.countDocuments(), count);
});
dbtest("signed events still must match amount, currency, session, owner and mode", async () => {
  const f = await fixture();
  for (const change of [{ amount_total: 1 }, { currency: "eur" }, { id: "cs_unrelated" }, { metadata: { orderId: String(f.order._id), customerId: "111111111111111111111111" } }]) {
    const event = { ...f.event, id: `evt_bad_${++sequence}`, data: { object: { ...f.event.data.object, ...change } } };
    await assert.rejects(applyPaymentEvent(event), { statusCode: 400 });
    assert.equal(await PaymentEvent.countDocuments({ _id: event.id }), 0);
  }
  await assert.rejects(applyPaymentEvent({ ...f.event, livemode: true }), { statusCode: 400 });
  assert.equal((await Order.findById(f.order._id).orFail()).paymentStatus, "PENDING");
});
dbtest("settlement, transaction, event and receipt commit atomically and duplicates are harmless", async () => {
  const f = await fixture();
  assert.deepEqual(await applyPaymentEvent(f.event), { processed: true });
  assert.deepEqual(await applyPaymentEvent(f.event), { duplicate: true });
  await applyPaymentEvent({ ...f.event, id: `evt_semantic_${++sequence}` });
  const order = await Order.findById(f.order._id).orFail();
  assert.equal(order.paymentStatus, "PAID");
  assert.equal(order.orderStatus, "PENDING");
  assert.equal(await Transaction.countDocuments({ order: order._id }), 1);
  assert.equal(await ReceiptOutbox.countDocuments({ order: order._id }), 1);
  assert.equal(await Notification.countDocuments({ message: `Payment received for order ${order._id}.` }), 1);
  assert.equal(await Cart.countDocuments({ _id: f.cart._id }), 0);
});
dbtest("concurrent duplicate deliveries produce exactly one payment record", async () => {
  const f = await fixture();
  await Promise.all(Array.from({ length: 5 }, () => applyPaymentEvent(f.event)));
  assert.equal(await Transaction.countDocuments({ order: f.order._id }), 1);
  assert.equal(await PaymentEvent.countDocuments({ _id: f.event.id }), 1);
  assert.equal(await ReceiptOutbox.countDocuments({ order: f.order._id }), 1);
});
dbtest("an internal failure rolls back the entire settlement and a retry succeeds", async t => {
  const f = await fixture();
  const before = await Product.findById(product._id).orFail();
  t.mock.method(ReceiptOutbox, "updateOne", async () => { throw new Error("simulated outbox failure"); });
  await assert.rejects(applyPaymentEvent(f.event), /outbox failure/);
  t.mock.restoreAll();
  assert.equal((await Order.findById(f.order._id).orFail()).paymentStatus, "PENDING");
  assert.equal(await Transaction.countDocuments({ order: f.order._id }), 0);
  assert.equal(await PaymentEvent.countDocuments({ _id: f.event.id }), 0);
  assert.equal(await Cart.countDocuments({ _id: f.cart._id }), 1);
  const after = await Product.findById(product._id).orFail();
  assert.equal(after.stockQuantity, before.stockQuantity);
  assert.equal(after.reservedQuantity, before.reservedQuantity);
  await applyPaymentEvent(f.event);
  assert.equal((await Order.findById(f.order._id).orFail()).paymentStatus, "PAID");
});
dbtest("settlement never deletes a cart edited after its checkout snapshot", async () => {
  const f = await fixture();
  await makeCart(f.context, 1);
  await applyPaymentEvent(f.event);
  const cart = await Cart.findById(f.cart._id).orFail();
  assert.ok(cart);
  assert.equal(cart.products.length, 2);
});
dbtest("late failure events cannot downgrade a successful payment", async () => {
  const f = await fixture(); await applyPaymentEvent(f.event);
  await applyPaymentEvent({ ...f.event, id: `evt_failed_${++sequence}`, type: "checkout.session.async_payment_failed" });
  assert.equal((await Order.findById(f.order._id).orFail()).paymentStatus, "PAID");
});
dbtest("partial/full refunds are monotonic even when events arrive out of order", async () => {
  const f = await fixture(); await applyPaymentEvent(f.event);
  const onHandAfterSale = (await Product.findById(product._id).orFail()).stockQuantity;
  const refund = (amount: number) => ({ id: `evt_refund_${++sequence}`, type: "charge.refunded", livemode: false, data: { object: { id: `ch_ci_${f.order._id}`, payment_intent: f.event.data.object.payment_intent, amount: f.order.amountMinor, amount_refunded: amount, currency: "usd" } } });
  await applyPaymentEvent(refund(500)); await applyPaymentEvent(refund(100));
  let order = await Order.findById(f.order._id).orFail();
  assert.equal(order.refundedAmountMinor, 500); assert.equal(order.paymentStatus, "PARTIALLY_REFUNDED");
  assert.ok(f.order.amountMinor);
  await applyPaymentEvent(refund(f.order.amountMinor));
  order = await Order.findById(f.order._id).orFail();
  assert.equal(order.paymentStatus, "REFUNDED");
  assert.equal((await Transaction.findOne({ order: order._id }).orFail()).transactionStatus, "REFUNDED");
  assert.equal((await Product.findById(product._id).orFail()).stockQuantity, onHandAfterSale, "A refund is not proof that physical merchandise was returned");
});
dbtest("receipt failures are retryable without retrying or duplicating the payment", async () => {
  const f = await fixture(); await applyPaymentEvent(f.event);
  // Isolate this fixture's work from receipt tasks created by other tests.
  await ReceiptOutbox.updateMany({ _id: { $ne: String(f.order._id) } }, { $set: { status: "sent" } });
  await dispatchReceipts({ sendMail: async () => { throw Object.assign(new Error("simulated SMTP failure"), { code: "EAUTH" }); } });
  let task = await ReceiptOutbox.findById(String(f.order._id)).orFail();
  assert.equal(task.status, "pending"); assert.equal(task.attempts, 1);
  await ReceiptOutbox.updateOne({ _id: task._id }, { $set: { nextAttemptAt: new Date(0) } });
  const messages: { to: string; html: string }[] = [];
  assert.equal(await dispatchReceipts({ sendMail: async (message: typeof messages[number]) => { messages.push(message); } }), 1);
  assert.equal(messages[0].to, f.context.user.email);
  assert.ok(messages[0].html.includes("Catalog &lt;item&gt;"));
  assert.equal((await ReceiptOutbox.findById(task._id).orFail()).status, "sent");
  assert.equal(await Transaction.countDocuments({ order: f.order._id }), 1);
});
dbtest("administrator status APIs cannot fabricate payments or bypass the platform allowlist", async () => {
  const f = await fixture();
  await assert.rejects(resolvers.Mutation.updateOrderStatus(null, { orderId: String(f.order._id), paymentStatus: "PAID", orderStatus: "SHIPPED" }, admin), { statusCode: 403 });
  await assert.rejects(resolvers.Query.getAllOrders(null, {}, otherAdmin), { statusCode: 403 });
  await assert.rejects(resolvers.Mutation.updateTransactionStatus(null, { transactionId: "111111111111111111111111", transactionStatus: "SUCCESSFUL" }, admin), { statusCode: 403 });
});

dbtest("password reset is single-use under concurrency and revokes old sessions", async () => {
  const context = await makeCustomer();
  const token = "a".repeat(64);
  const digest = createHash("sha256").update(token).digest("hex");
  const oldSession = jwt.sign({ customerId: context.userId }, secret, { expiresIn: "1h" });
  await Customer.updateOne({ _id: context.userId }, { $set: { resetPasswordToken: digest, resetPasswordExpire: Date.now() + 60000 } });
  const attempts = await Promise.allSettled(["a-new-long-password", "a-second-long-password"].map(newPassword => resolvers.Mutation.resetPassword(null, { token, newPassword }, { ip: "127.0.0.1" })));
  assert.equal(attempts.filter(item => item.status === "fulfilled").length, 1);
  assert.equal(attempts.filter(item => item.status === "rejected").length, 1);
  assert.equal((await authenticateUser(oldSession)).userId, null);
  const user = await Customer.findById(context.userId).orFail();
  assert.equal(user.authVersion, 1);
  assert.equal(user.resetPasswordToken, undefined);
});

function fakeStripe() {
  const sessions = new Map<string, FakeSession>();
  const calls: CheckoutCall[] = [];
  const client = { checkout: { sessions: {
    create: async (params: CheckoutParams, options: CheckoutOptions) => {
      calls.push({ params: structuredClone(params), options: { ...options } });
      const id = `cs_test_${params.metadata.orderId}`;
      if (!sessions.has(id)) sessions.set(id, fakeSession(id, params));
      return structuredClone(sessions.get(id));
    },
    retrieve: async (id: string) => structuredClone(sessions.get(id)),
    expire: async (id: string) => {
      const item = sessions.get(id);
      assert.ok(item);
      if (item.status !== "open") throw new Error("Session is no longer open");
      item.status = "expired";
      item.url = null;
      return structuredClone(item);
    },
    list: async (): Promise<{ data: FakeSession[]; has_more?: boolean }> => ({ data: [...sessions.values()].map(item => structuredClone(item)), has_more: false }),
  } } };
  return { client, calls, sessions };
}

async function inventoryProduct(stock = 5, input = {}) {
  return Product.create({ title: `Inventory item ${++sequence}`, SKU: `INVENTORY-${sequence}`, price: 10, stockQuantity: stock, company: store._id, status: "Available", ...input });
}
type Line = { product: Entity; quantity?: number; color?: string; size?: string };
async function inventoryCart(lines: Line[], context?: Principal) {
  context ||= await makeCustomer();
  const cart = await resolvers.Mutation.createCart(null, { input: { userId: context.userId, products: lines.map(line => ({ ProductID: String(line.product._id), quantity: line.quantity || 1, color: line.color, size: line.size })) } }, context);
  return { context, cart, args: { customerId: context.userId, cartId: String(cart._id), shippingAddress: address, locale: "en" } };
}
async function inventoryFixture(stock = 5, quantity = 2) {
  const item = await inventoryProduct(stock);
  const f = await inventoryCart([{ product: item, quantity }]);
  const provider = fakeStripe();
  const result = await createCheckout(f.args, f.context, provider.client);
  const order = await Order.findById(result.order).orFail();
  const { checkoutSessionId, checkoutExpiresAt } = order;
  assert.ok(checkoutSessionId && checkoutExpiresAt);
  return { ...f, item, provider, result, order, checkoutSessionId, checkoutExpiresAt };
}
function paidInventoryEvent(f: { provider: ReturnType<typeof fakeStripe>; order: Entity & { checkoutSessionId?: string | null } }, id = `evt_inventory_${++sequence}`) {
  assert.ok(f.order.checkoutSessionId);
  const checkout = structuredClone(f.provider.sessions.get(f.order.checkoutSessionId));
  assert.ok(checkout);
  Object.assign(checkout, { status: "complete", payment_status: "paid", payment_intent: `pi_inventory_${f.order._id}` });
  return { id, type: "checkout.session.completed", livemode: false, data: { object: checkout } };
}

dbtest("save and restore move a variant once, keep its baseline, and recheck current price and stock", async () => {
  const item = await inventoryProduct(2, { colors: ["Blue"], sizes: ["M"] });
  const f = await inventoryCart([{ product: item, quantity: 2, color: "Blue", size: "M" }]);
  const args = { cartId: f.args.cartId, productId: String(f.cart.products[0]._id) };
  const attempts = await Promise.allSettled([1, 2].map(() => resolvers.Mutation.saveCartItem(null, args, f.context)));
  assert.equal(attempts.filter(result => result.status === "fulfilled").length, 1);
  const saved = await Cart.findById(f.cart._id).orFail();
  assert.equal(saved.totalAmount, 0);
  assert.equal(saved.products.length, 0);
  assert.equal(saved.savedProducts.length, 1);
  assert.equal(saved.savedProducts[0].price, 10);
  await Product.updateOne({ _id: item._id }, { $set: { discount: 25, stockQuantity: 1 } });
  const { Cart: fields }: typeof import("../GraphQL/Resolver/cartResolver") = require("../GraphQL/Resolver/cartResolver");
  const [watch] = await fields.savedProducts(saved, {}, f.context);
  assert.equal(watch.currentPrice, 7.5);
  assert.equal(watch.available, false);
  assert.equal(watch.price, 10);
  await assert.rejects(resolvers.Mutation.restoreCartItem(null, args, f.context), { statusCode: 409 });
  assert.equal((await Cart.findById(f.cart._id).orFail()).savedProducts.length, 1);
  await Product.updateOne({ _id: item._id }, { $set: { stockQuantity: 2 } });
  await resolvers.Mutation.restoreCartItem(null, args, f.context);
  const restored = await Cart.findById(f.cart._id).orFail();
  assert.equal(restored.savedProducts.length, 0);
  assert.equal(restored.products.length, 1);
  assert.equal(restored.totalAmount, 15);
  const line = restored.products[0];
  assert.deepEqual([String(line._id), line.quantity, line.color, line.size], [args.productId, 2, "Blue", "M"]);
});

dbtest("settlement preserves saved variants without charging or reserving them, including after delisting", async () => {
  const item = await inventoryProduct(2, { sizes: ["M", "L"] });
  const f = await inventoryCart([{ product: item, size: "M" }, { product: item, size: "L" }]);
  const args = { cartId: f.args.cartId, productId: String(f.cart.products[0]._id) };
  await resolvers.Mutation.saveCartItem(null, args, f.context);
  const provider = fakeStripe();
  const result = await createCheckout(f.args, f.context, provider.client);
  const order = await Order.findById(result.order).orFail();
  assert.deepEqual(order.products.map(line => line.size), ["L"]);
  assert.equal(order.amountMinor, 1000);
  assert.equal((await Product.findById(item._id).orFail()).reservedQuantity, 1);
  await applyPaymentEvent(paidInventoryEvent({ order, provider }));
  const paid = await Cart.findById(f.cart._id).orFail();
  assert.equal(paid.totalAmount, 0);
  assert.equal(paid.products.length, 0);
  assert.deepEqual(paid.savedProducts.map(line => line.size), ["M"]);
  await Product.updateOne({ _id: item._id }, { $set: { status: "Unavailable" } });
  await assert.rejects(resolvers.Mutation.restoreCartItem(null, args, f.context), { statusCode: 400 });
  await resolvers.Mutation.deleteSavedItem(null, args, f.context);
  assert.equal((await Cart.findById(f.cart._id).orFail()).savedProducts.length, 0);
});

dbtest("simultaneous buyers cannot reserve or sell more units than exist", async () => {
  const item = await inventoryProduct(3);
  const carts = await Promise.all(Array.from({ length: 10 }, () => inventoryCart([{ product: item }])));
  const provider = fakeStripe();
  const attempts = await Promise.allSettled(carts.map(f => createCheckout(f.args, f.context, provider.client)));
  const accepted = attempts.filter(attempt => attempt.status === "fulfilled");
  assert.equal(accepted.length, 3);
  assert.equal(attempts.filter(attempt => attempt.status === "rejected" && attempt.reason.statusCode === 409).length, 7);
  let row = await Product.findById(item._id).orFail();
  assert.equal(row.stockQuantity, 3);
  assert.equal(row.reservedQuantity, 3);
  assert.equal(availableQuantity(row), 0);
  await Promise.all(accepted.map(async attempt => {
    const order = await Order.findById(attempt.value.order).orFail();
    await applyPaymentEvent(paidInventoryEvent({ provider, order }));
  }));
  row = await Product.findById(item._id).orFail();
  assert.equal(row.stockQuantity, 0);
  assert.equal(row.reservedQuantity, 0);
  assert.equal(await Order.countDocuments({ "products.productId": item._id, paymentStatus: "PAID", inventoryStatus: "COMMITTED" }), 3);
});

dbtest("concurrent duplicate checkout requests hold stock once and use one provider key", async () => {
  const item = await inventoryProduct(1);
  const f = await inventoryCart([{ product: item }]);
  const provider = fakeStripe();
  const attempts = await Promise.all(Array.from({ length: 8 }, () => createCheckout(f.args, f.context, provider.client)));
  assert.equal(new Set(attempts.map(result => result.order)).size, 1);
  assert.equal(provider.sessions.size, 1);
  assert.equal(new Set(provider.calls.map(call => call.options.idempotencyKey)).size, 1);
  assert.equal((await Product.findById(item._id).orFail()).reservedQuantity, 1);
  assert.equal(await Order.countDocuments({ cart: f.cart._id }), 1);
  assert.deepEqual(await createCheckout(f.args, f.context, provider.client), attempts[0], "A customer can resume their own hold even when public availability is zero");
});

dbtest("failure reserving a later product rolls back every line and the order", async t => {
  const a = await inventoryProduct(1); const b = await inventoryProduct(1);
  const f = await inventoryCart([{ product: a }, { product: b }]);
  const provider = fakeStripe();
  const original = Product.updateOne.bind(Product);
  let writes = 0;
  t.mock.method(Product, "updateOne", (...args: Parameters<typeof original>) => {
    const update = args[1];
    if (update && "$inc" in update && Number(update.$inc?.reservedQuantity) > 0 && ++writes === 2) throw new Error("simulated second reservation failure");
    return original(...args);
  });
  await assert.rejects(createCheckout(f.args, f.context, provider.client), /second reservation failure/);
  t.mock.restoreAll();
  assert.equal((await Product.findById(a._id).orFail()).reservedQuantity, 0);
  assert.equal((await Product.findById(b._id).orFail()).reservedQuantity, 0);
  assert.equal(await Order.countDocuments({ cart: f.cart._id }), 0);
  assert.equal(provider.calls.length, 0);
  await createCheckout(f.args, f.context, provider.client);
  assert.equal((await Product.findById(a._id).orFail()).reservedQuantity, 1);
  assert.equal((await Product.findById(b._id).orFail()).reservedQuantity, 1);
});

dbtest("variant lines reserve their combined physical quantity and settle once", async () => {
  const item = await inventoryProduct(5, { colors: ["Blue", "Black"], sizes: ["M", "L"] });
  const f = await inventoryCart([{ product: item, quantity: 2, color: "Blue", size: "M" }, { product: item, quantity: 3, color: "Black", size: "L" }]);
  const provider = fakeStripe();
  const result = await createCheckout(f.args, f.context, provider.client);
  const order = await Order.findById(result.order).orFail();
  assert.equal((await Product.findById(item._id).orFail()).reservedQuantity, 5);
  assert.deepEqual(order.products.map(line => line.size), ["M", "L"]);
  const event = paidInventoryEvent({ order, provider });
  await Promise.all([applyPaymentEvent(event), applyPaymentEvent(event)]);
  const row = await Product.findById(item._id).orFail();
  assert.equal(row.stockQuantity, 0);
  assert.equal(row.reservedQuantity, 0);
});

dbtest("an uncertain provider response keeps stock reserved and retries the same immutable request", async () => {
  const item = await inventoryProduct(1);
  const f = await inventoryCart([{ product: item }]);
  const provider = fakeStripe();
  const create = provider.client.checkout.sessions.create;
  let first = true;
  provider.client.checkout.sessions.create = async (...args) => {
    const checkout = await create(...args);
    if (first) { first = false; throw Object.assign(new Error("connection reset after provider created checkout"), { code: "ECONNRESET" }); }
    return checkout;
  };
  await assert.rejects(createCheckout(f.args, f.context, provider.client), /connection reset/);
  assert.equal((await Product.findById(item._id).orFail()).reservedQuantity, 1);
  assert.equal(await Order.countDocuments({ cart: f.cart._id }), 1);
  await createCheckout(f.args, f.context, provider.client);
  assert.deepEqual(provider.calls[0], provider.calls[1]);
  assert.equal(provider.sessions.size, 1);
  assert.equal((await Product.findById(item._id).orFail()).reservedQuantity, 1);
});

dbtest("customer cancellation verifies ownership and provider expiry, then releases exactly once", async () => {
  const f = await inventoryFixture();
  const other = await makeCustomer();
  await assert.rejects(cancelCheckout(String(f.order._id), other, f.provider.client), { statusCode: 403 });
  assert.equal((await Product.findById(f.item._id).orFail()).reservedQuantity, 2);
  await Promise.all([cancelCheckout(String(f.order._id), f.context, f.provider.client), cancelCheckout(String(f.order._id), f.context, f.provider.client)]);
  const order = await Order.findById(f.order._id).orFail();
  const row = await Product.findById(f.item._id).orFail();
  assert.equal(order.inventoryStatus, "RELEASED");
  assert.equal(order.paymentStatus, "FAILED");
  assert.equal(order.orderStatus, "CANCELED");
  assert.equal(order.activeCartKey, undefined);
  assert.equal(row.stockQuantity, 5);
  assert.equal(row.reservedQuantity, 0);
  assert.ok(order.checkoutSessionId);
  assert.equal(f.provider.sessions.get(order.checkoutSessionId)?.status, "expired");
  const retry = await createCheckout(f.args, f.context, f.provider.client);
  assert.notEqual(retry.order, String(order._id), "A canceled attempt must not permanently poison the cart's idempotency key");
  assert.equal((await Product.findById(f.item._id).orFail()).reservedQuantity, 2);
});

dbtest("an active checkout prevents a second address from obtaining another hold", async () => {
  const f = await inventoryFixture();
  await assert.rejects(createCheckout({ ...f.args, shippingAddress: { ...address, street: "Changed" } }, f.context, f.provider.client), { statusCode: 409 });
  assert.equal(await Order.countDocuments({ cart: f.cart._id }), 1);
  assert.equal((await Product.findById(f.item._id).orFail()).reservedQuantity, 2);
});

dbtest("a local expiry or provider outage alone never releases stock", async () => {
  const f = await inventoryFixture();
  const before = new Date(Date.now() - 1000);
  await Order.updateOne({ _id: f.order._id }, { $set: { reservationExpiresAt: before, reservationCheckAfter: before } });
  const expire = f.provider.client.checkout.sessions.expire;
  f.provider.client.checkout.sessions.expire = async () => { throw new Error("provider network unavailable"); };
  await reconcileReservations({ stripeClient: f.provider.client });
  assert.equal((await Product.findById(f.item._id).orFail()).reservedQuantity, 2);
  assert.equal((await Order.findById(f.order._id).orFail()).paymentStatus, "PENDING");
  f.provider.client.checkout.sessions.expire = expire;
  await Order.updateOne({ _id: f.order._id }, { $set: { reservationCheckAfter: before } });
  await reconcileReservations({ stripeClient: f.provider.client });
  assert.equal((await Product.findById(f.item._id).orFail()).reservedQuantity, 0);
  assert.equal((await Order.findById(f.order._id).orFail()).inventoryStatus, "RELEASED");
});

dbtest("payment winning a cancellation race commits stock instead of releasing it", async () => {
  const f = await inventoryFixture();
  f.provider.client.checkout.sessions.expire = async id => {
    const session = f.provider.sessions.get(id);
    assert.ok(session);
    Object.assign(session, { status: "complete", payment_status: "paid", payment_intent: `pi_inventory_${f.order._id}` });
    throw new Error("Session completed before expiry");
  };
  await assert.rejects(cancelCheckout(String(f.order._id), f.context, f.provider.client), { statusCode: 409 });
  const row = await Product.findById(f.item._id).orFail();
  assert.equal(row.stockQuantity, 3);
  assert.equal(row.reservedQuantity, 0);
  assert.equal((await Order.findById(f.order._id).orFail()).paymentStatus, "PAID");
  assert.equal(await Transaction.countDocuments({ order: f.order._id }), 1);
});

dbtest("a delayed success cannot sell stock already released by a definitive expiry", async () => {
  const f = await inventoryFixture();
  await cancelCheckout(String(f.order._id), f.context, f.provider.client);
  await assert.rejects(applyPaymentEvent(paidInventoryEvent(f)), { statusCode: 503 });
  assert.equal((await Product.findById(f.item._id).orFail()).stockQuantity, 5);
  assert.equal(await Transaction.countDocuments({ order: f.order._id }), 0);
});

dbtest("expired unlinked sessions are recovered from Stripe before stock is released", async () => {
  const f = await inventoryFixture();
  await Order.updateOne({ _id: f.order._id }, { $unset: { checkoutSessionId: 1, checkoutUrl: 1 }, $set: { reservationCheckAfter: new Date(0) } });
  const remote = f.provider.sessions.get(f.checkoutSessionId);
  assert.ok(remote);
  remote.status = "expired"; remote.url = null;
  const now = new Date(f.checkoutExpiresAt.getTime() + 180000);
  await reconcileReservations({ stripeClient: f.provider.client, now });
  const order = await Order.findById(f.order._id).orFail();
  assert.equal(order.checkoutSessionId, remote.id);
  assert.equal(order.inventoryStatus, "RELEASED");
  assert.equal((await Product.findById(f.item._id).orFail()).reservedQuantity, 0);
});

dbtest("an absent provider session only releases after its creation window closes", async () => {
  const f = await inventoryFixture();
  await Order.updateOne({ _id: f.order._id }, { $unset: { checkoutSessionId: 1, checkoutUrl: 1 }, $set: { reservationCheckAfter: new Date(0) } });
  f.provider.sessions.clear();
  await reconcileReservations({ stripeClient: f.provider.client, now: new Date(f.checkoutExpiresAt.getTime() - 60000) });
  assert.equal((await Product.findById(f.item._id).orFail()).reservedQuantity, 2);
  await reconcileReservations({ stripeClient: f.provider.client, now: new Date(f.checkoutExpiresAt.getTime() + 180000) });
  assert.equal((await Product.findById(f.item._id).orFail()).reservedQuantity, 0);
  assert.equal((await Order.findById(f.order._id).orFail()).inventoryStatus, "RELEASED");
});

dbtest("a malformed provider list cannot be mistaken for proof that no session exists", async () => {
  const f = await inventoryFixture();
  await Order.updateOne({ _id: f.order._id }, { $unset: { checkoutSessionId: 1, checkoutUrl: 1 }, $set: { reservationCheckAfter: new Date(0) } });
  f.provider.client.checkout.sessions.list = async () => ({ data: [] });
  const result = await reconcileReservations({ stripeClient: f.provider.client, now: new Date(f.checkoutExpiresAt.getTime() + 180000) });
  assert.ok(result.failed > 0);
  assert.equal((await Product.findById(f.item._id).orFail()).reservedQuantity, 2);
  assert.equal((await Order.findById(f.order._id).orFail()).inventoryStatus, "RESERVED");
});

dbtest("staff cannot delete reserved products, reduce stock below holds or overwrite a stale version", async () => {
  const item = await inventoryProduct(2);
  const stale = await Product.findById(item._id).orFail();
  const f = await inventoryCart([{ product: item }]);
  await createCheckout(f.args, f.context, fakeStripe().client);
  stale.stockQuantity = 1;
  await assert.rejects(stale.save(), { name: "VersionError" });
  const permissions = await Permission.create([{ module: "Products", name: "Edit Products" }, { module: "Products", name: "Delete Products" }]);
  await User.updateOne({ _id: admin.userId }, { $set: { permissions: permissions.map(permission => permission._id) } });
  const authorized = await identity({ userId: admin.userId });
  await assert.rejects(resolvers.Mutation.updatePhysicalProduct(null, { id: String(item._id), input: { stockQuantity: 0 } }, authorized), { statusCode: 409 });
  await assert.rejects(resolvers.Mutation.deletePhysicalProduct(null, { id: String(item._id) }, authorized), { statusCode: 409 });
  assert.equal((await Product.findById(item._id).orFail()).stockQuantity, 2);
});

dbtest("catalog search and discounted-price sort apply before pagination and count only matching available stock", async () => {
  const prefix = `Search ${++sequence}`;
  const a = await inventoryProduct(3, { title: `${prefix} A`, price: 50, discount: 80 });
  const b = await inventoryProduct(1, { title: `${prefix} B`, price: 20 });
  await inventoryProduct(0, { title: `${prefix} unavailable`, price: 1 });
  const page = await resolvers.Query.physicalProducts(null, { search: prefix, sort: "priceLow", inStock: true, pagination: { page: 1, limit: 1 } }, {});
  assert.equal(page.total, 2);
  assert.equal(page.totalPages, 2);
  assert.equal(String(page.products[0]._id), String(a._id));
  const next = await resolvers.Query.physicalProducts(null, { search: prefix, sort: "priceLow", inStock: true, pagination: { page: 2, limit: 1 } }, {});
  assert.equal(String(next.products[0]._id), String(b._id));
});

dbtest("exact order recovery reaches an older checkout without exposing another customer's order", async () => {
  const f = await inventoryFixture();
  const other = await makeCustomer();
  await Order.collection.updateOne({ _id: f.order._id }, { $set: { createdAt: new Date(0) } });
  await Order.insertMany(Array.from({ length: 101 }, () => ({ customer: f.context.userId, products: [], finalTotal: 0 })));
  const recent = await resolvers.Query.GetMyOrder(null, { customerId: f.context.userId }, f.context);
  assert.equal(recent.length, 100);
  assert.equal(recent.some(order => String(order._id) === String(f.order._id)), false);
  const exact = await resolvers.Query.GetMyOrder(null, { customerId: f.context.userId, orderId: String(f.order._id) }, f.context);
  assert.equal(exact.length, 1);
  assert.equal(String(exact[0]._id), String(f.order._id));
  assert.deepEqual(await resolvers.Query.GetMyOrder(null, { customerId: other.userId, orderId: String(f.order._id) }, other), []);
  await assert.rejects(resolvers.Query.GetMyOrder(null, { customerId: f.context.userId, orderId: String(f.order._id) }, other), { statusCode: 403 });
  await assert.rejects(resolvers.Query.GetMyOrder(null, { customerId: f.context.userId, orderId: "invalid" }, f.context), { statusCode: 400 });
});


dbtest("Maison merchant catalog and AI use the existing company and product permissions", async () => {
  const permission = await Permission.create({ module: "Products", name: "Add Products" });
  const a = await User.create({ email: "maison-a@example.invalid", firstname: "Merchant", lastname: "A", company: store._id, password: "fixture", role: "User", permissions: [permission._id] });
  const b = await User.create({ email: "maison-b@example.invalid", firstname: "Merchant", lastname: "B", company: otherStore._id, password: "fixture", role: "User", permissions: [permission._id] });
  const context = (u: Entity) => identity({ userId: String(u._id) });
  const foreign = await Product.create({ title: "Maison other company", SKU: "CI-MAISON-B", price: 42, stockQuantity: 3, company: otherStore._id, status: "Available", images: [] });
  const oldFlag = process.env.MAISON_PRODUCT_AI_ENABLED;
  try {
    const [ctxA, ctxB] = await Promise.all([context(a), context(b)]);
    const own = await resolvers.Query.merchantPhysicalProducts(null, { pagination: {page:1,limit:100} }, ctxA);
    const theirs = await resolvers.Query.merchantPhysicalProducts(null, { pagination: {page:1,limit:100} }, ctxB);
    assert.ok(own.products.some(p => String(p._id) === String(product._id)));
    assert.ok(own.products.every(p => String(p.company) === String(store._id)));
    assert.ok(theirs.products.some(p => String(p._id) === String(foreign._id)));
    assert.ok(theirs.products.every(p => String(p.company) === String(otherStore._id)));
    await assert.rejects(resolvers.Query.merchantPhysicalProducts(null, {}, otherAdmin), { statusCode: 403 });
    process.env.MAISON_PRODUCT_AI_ENABLED = "false";
    assert.equal(await resolvers.Query.merchantProductAiEnabled(null, {}, ctxA), false);
    await assert.rejects(resolvers.Mutation.suggestPhysicalProduct(null, {input: {consent:true,language:"ar",notes:"coat"}}, ctxA), { statusCode: 503 });
  } finally {
    if (oldFlag === undefined) delete process.env.MAISON_PRODUCT_AI_ENABLED;
    else process.env.MAISON_PRODUCT_AI_ENABLED = oldFlag;
    await Product.deleteOne({_id:foreign._id});
    await User.deleteMany({_id:{$in:[a._id,b._id]}});
    await Permission.deleteOne({_id:permission._id});
  }
});
