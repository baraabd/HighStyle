"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes, randomUUID } = require("node:crypto");
const { once } = require("node:events");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const Stripe = require("stripe");
const enabled = process.env.RUN_DB_TESTS === "true";
const parentUri = "mongodb://127.0.0.1:27017/highstyle_ci?replicaSet=rs0";
if (enabled && process.env.MONGODB_TEST_URI !== parentUri) throw Error("HTTP lifecycle tests require the exact isolated loopback CI database profile");
const uri = "mongodb://127.0.0.1:27017/highstyle_lifecycle_ci?replicaSet=rs0";

test("HTTP lifecycle: merchant publication, simultaneous sessions, customer cart, signed settlement, fulfillment, refund and cancellation", {
  skip: enabled ? false : "Requires the isolated MongoDB replica set", timeout: 90000,
}, async t => {
  const originalEnv = { ...process.env };
  Object.assign(process.env, { NODE_ENV: "test", APP_ENV: "test", JWT_SECRET: randomBytes(48).toString("hex"), PAYMENTS_ENABLED: "true", STRIPE_MODE: "test", LIVE_PAYMENTS_APPROVED: "false", STRIPE_SECRET_KEY: "sk_test_isolated_fake_provider", STRIPE_WEBHOOK_SECRET: "whsec_" + randomBytes(32).toString("hex"), FRONTEND_URL: "https://store.example", CORS_ALLOWED_ORIGINS: "http://localhost:3000,http://localhost:3001", COOKIE_SECURE: "false", COOKIE_SAME_SITE: "lax" });
  delete process.env.COOKIE_DOMAIN;
  const sessions = new Map();
  const providerKeys = new Map();
  const provider = { webhooks: Stripe.webhooks, checkout: { sessions: {
    create: async (params, options) => {
      if (providerKeys.has(options.idempotencyKey)) return providerKeys.get(options.idempotencyKey);
      const id = "cs_test_" + params.client_reference_id;
      const session = { id, url: "https://checkout.stripe.com/c/pay/" + id, mode: "payment", status: "open", payment_status: "unpaid", livemode: false, currency: "usd", amount_total: params.line_items.reduce((n, item) => n + item.quantity * item.price_data.unit_amount, 0), client_reference_id: params.client_reference_id, metadata: params.metadata };
      sessions.set(id, session); providerKeys.set(options.idempotencyKey, session); return session;
    },
    retrieve: async id => { assert.ok(sessions.has(id)); return sessions.get(id); },
    expire: async id => { const session = sessions.get(id); assert.ok(session); session.status = "expired"; return session; },
  } } };
  // Only external provider transport is substituted; HTTP/auth/signatures/database are real.
  t.mock.method(require("../Services/stripeClient"), "getStripe", () => provider);
  const { createApp } = require("../app");
  const Company = require("../Model/companyModel");
  const User = require("../Model/userModel");
  const Permission = require("../Model/permissionModel");
  const Product = require("../Model/physicalProductModel");
  const Order = require("../Model/orderModel");
  const PaymentEvent = require("../Model/paymentEventModel");
  const Transaction = require("../Model/transactionModel");
  const Receipt = require("../Model/receiptOutboxModel");
  const { PERMISSION_MATRIX } = require("../scripts/bootstrap-local-admin");
  const lease = randomUUID();
  let owned = false, http, server, db;
  try {
    await mongoose.connect(uri, { autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 10000 });
    db = mongoose.connection.db;
    const hello = await db.admin().command({ hello: 1 });
    assert.equal(hello.setName, "rs0"); assert.equal(hello.isWritablePrimary, true);
    assert.deepEqual(hello.hosts, ["127.0.0.1:27017"]);
    assert.equal((await db.listCollections({}, { nameOnly: true }).toArray()).length, 0, "Refusing to modify a pre-existing lifecycle database");
    await db.collection("ci_lease").insertOne({ _id: lease }); owned = true;
    for (const Model of Object.values(mongoose.models)) { await Model.createCollection(); await Model.createIndexes(); }
    const company = await Company.create({ name: "HTTP lifecycle merchant" });
    const foreign = await Company.create({ name: "HTTP lifecycle other merchant" });
    const permissions = await Permission.insertMany(Object.entries(PERMISSION_MATRIX).flatMap(([module, names]) => names.map(name => ({ module, name }))));
    const password = randomBytes(30).toString("base64url");
    const staff = await User.create({ email: "admin@http-lifecycle.invalid", firstname: "Test", lastname: "Admin", role: "Admin", company: company._id, permissions: permissions.map(p => p._id), password: await bcrypt.hash(password, 10) });
    process.env.PLATFORM_ADMIN_IDS = String(staff._id);
    const application = await createApp(); server = application.server;
    http = application.app.listen(0, "127.0.0.1"); await once(http, "listening");
    const base = `http://127.0.0.1:${http.address().port}`;
    const jar = new Map();
    async function request(query, variables = {}, client = "storefront", { cookies = jar, expectedError } = {}) {
      const response = await fetch(base + "/graphql", { method: "POST", headers: { "Content-Type": "application/json", "X-HighStyle-Client": client, Cookie: [...cookies].map(([key, value]) => `${key}=${value}`).join("; ") }, body: JSON.stringify({ query, variables }) });
      for (const entry of response.headers.getSetCookie()) {
        const first = entry.split(";", 1)[0]; const cut = first.indexOf("="); const name = first.slice(0, cut); const value = first.slice(cut + 1);
        if (/Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(entry) || !value) cookies.delete(name); else cookies.set(name, value);
        if (value) assert.match(entry, /HttpOnly/i);
      }
      const result = await response.json();
      if (expectedError) { assert.equal(result.errors?.[0]?.extensions?.code, expectedError, JSON.stringify(result)); return result; }
      assert.equal(response.status, 200, JSON.stringify(result)); assert.equal(result.errors, undefined, JSON.stringify(result.errors)); return result.data;
    }
    async function webhook(event, expect = 200) {
      const body = JSON.stringify(event);
      const signature = Stripe.webhooks.generateTestHeaderString({ payload: body, secret: process.env.STRIPE_WEBHOOK_SECRET });
      const response = await fetch(base + "/webhook", { method: "POST", headers: { "Content-Type": "application/json", "Stripe-Signature": signature }, body });
      assert.equal(response.status, expect); return response.json();
    }
    await request('mutation($email:String!,$password:String!){login(email:$email,password:$password,rememberMe:false){user{id}}}', { email: staff.email, password }, "admin");
    assert.ok(jar.has("hs_staff_token")); assert.ok(!jar.has("token"));
    const category = (await request('mutation {createCategory(name:"Lifecycle",type:Physical,description:"Integration collection"){id}}', {}, "admin")).createCategory;
    const subcategory = (await request('mutation($category:ID!){createSubcategory(name:"Test collection",type:Physical,description:"Integration",categoryId:$category){id}}', { category: category.id }, "admin")).createSubcategory;
    const input = { title: "Lifecycle product", description: "Real integration product", SKU: "LIFECYCLE-001", category: category.id, subcategory: subcategory.id, price: 25, discount: 20, stockQuantity: 12, metaTitle: "Lifecycle", metaDescription: "Integration", colors: [], sizes: [], tags: ["lifecycle"], status: "Unavailable" };
    const item = (await request('mutation($input:PhysicalProductInput!){createPhysicalProduct(input:$input){id title}}', { input }, "admin")).createPhysicalProduct;
    assert.equal((await request('query($id:ID!){physicalProduct(id:$id){id}}', { id: item.id })).physicalProduct, null);
    assert.equal((await request('{physicalProducts{total}}')).physicalProducts.total, 0);
    assert.equal((await request('{merchantPhysicalProducts(status:Unavailable){total}}', {}, "admin")).merchantPhysicalProducts.total, 1);
    await request('mutation($id:ID!,$input:UpdatePhysicalProductInput!){updatePhysicalProduct(id:$id,input:$input){id status}}', { id: item.id, input: { category: category.id, subcategory: subcategory.id, status: "Available" } }, "admin");
    const foreignProduct = await Product.create({ title: "Foreign", SKU: "FOREIGN-001", price: 10, stockQuantity: 1, status: "Available", company: foreign._id });
    assert.equal((await request('query($id:ID!){merchantPhysicalProduct(id:$id){id}}', { id: String(foreignProduct._id) }, "admin")).merchantPhysicalProduct, null);
    assert.equal((await request('{physicalProducts(pagination:{page:1,limit:1}){total totalPages products{id}}}')).physicalProducts.totalPages, 2);
    assert.equal((await request('{merchantPhysicalProducts{total}}', {}, "admin")).merchantPhysicalProducts.total, 1);
    t.diagnostic("Merchant draft/publish and public pagination use the same records; foreign tenant records cannot be read through the editor");
    const customerPassword = randomBytes(30).toString("base64url");
    const customer = (await request('mutation($input:CustomerInput!,$password:String!){createCustomer(input:$input,password:$password){id}}', { input: { firstname: "HTTP", lastname: "Customer", email: "customer@http-lifecycle.invalid" }, password: customerPassword })).createCustomer;
    await request('mutation($email:String!,$password:String!){loginCustomer(email:$email,password:$password){customer{id}}}', { email: "customer@http-lifecycle.invalid", password: customerPassword });
    assert.ok(jar.has("hs_staff_token") && jar.has("hs_customer_token"));
    assert.equal((await request('{me{id}}', {}, "admin")).me.id, String(staff._id));
    assert.equal((await request('{currentCustomer{id}}')).currentCustomer.id, customer.id);
    await request('{me{id}}', {}, "storefront", { expectedError: "FORBIDDEN" });
    t.diagnostic("Real staff and customer HTTP sessions coexist in one cookie jar without changing each other's identity");
    async function cartFor(quantity) {
      return (await request('mutation($input:CartInput!){createCart(input:$input){id totalAmount products{_id title price quantity}}}', { input: { userId: customer.id, totalAmount: 0.01, products: [{ ProductID: item.id, title: "Forged price", price: 0.01, totalAmount: 0.01, quantity }] } })).createCart;
    }
    const cart = await cartFor(2); assert.equal(cart.totalAmount, 40); assert.equal(cart.products[0].price, 20);
    const address = { street: "Fixture Road", city: "Test", state: "Test", postalCode: "12345", country: "SE" };
    const checkoutQuery = 'mutation($customer:ID!,$cart:ID!,$address:ShippingAddressInput!){AddOrder(customerId:$customer,cartId:$cart,shippingAddress:$address,locale:"en"){order paymentIntentClientSecret}}';
    const args = { customer: customer.id, cart: cart.id, address };
    const checkout = (await request(checkoutQuery, args)).AddOrder;
    assert.deepEqual((await request(checkoutQuery, args)).AddOrder, checkout);
    assert.equal(providerKeys.size, 1); assert.equal((await Product.findById(item.id)).reservedQuantity, 2);
    const order = await Order.findById(checkout.order);
    const session = sessions.get(order.checkoutSessionId);
    session.status = "complete"; session.payment_status = "paid"; session.payment_intent = "pi_lifecycle_paid";
    const paidEvent = { id: "evt_http_paid", type: "checkout.session.completed", livemode: false, data: { object: session } };
    await webhook(paidEvent); assert.equal((await webhook(paidEvent)).duplicate, true);
    assert.equal(await Transaction.countDocuments({ order: order._id }), 1);
    assert.equal(await PaymentEvent.countDocuments({ _id: paidEvent.id }), 1);
    assert.equal((await Product.findById(item.id)).stockQuantity, 10); assert.equal((await Product.findById(item.id)).reservedQuantity, 0);
    const messages = [];
    const { dispatchReceipts } = require("../Services/receiptOutbox");
    assert.equal(await dispatchReceipts({ sendMail: async data => messages.push(data) }), 1);
    assert.equal(await dispatchReceipts({ sendMail: async data => messages.push(data) }), 0);
    assert.equal(messages[0].to, "customer@http-lifecycle.invalid");
    assert.equal((await Receipt.findById(String(order._id))).status, "sent");
    const fulfillment = 'mutation($id:ID!,$status:OrderStatus!){updateOrderStatus(orderId:$id,orderStatus:$status,paymentStatus:PAID){id orderStatus}}';
    await request(fulfillment, { id: String(order._id), status: "COMPLETED" }, "admin", { expectedError: "CONFLICT" });
    for (const status of ["SHIPPED", "DELIVERED", "COMPLETED"]) await request(fulfillment, { id: String(order._id), status }, "admin");
    const history = (await request('query($customer:ID!){GetMyOrder(customerId:$customer){id paymentStatus orderStatus}}', { customer: customer.id })).GetMyOrder;
    assert.equal(history[0].paymentStatus, "PAID"); assert.equal(history[0].orderStatus, "COMPLETED");
    t.diagnostic("Server-priced checkout, idempotent hold, signed HTTP settlement, one receipt and ordered fulfillment transitions completed");
    await webhook({ id: "evt_http_refund", type: "charge.refunded", livemode: false, data: { object: { payment_intent: "pi_lifecycle_paid", amount: 4000, amount_refunded: 4000, currency: "usd" } } });
    assert.equal((await Order.findById(order._id)).paymentStatus, "REFUNDED");
    assert.equal((await Product.findById(item.id)).stockQuantity, 10, "A refund is not proof of a physical return");
    const secondCart = await cartFor(1);
    const second = (await request(checkoutQuery, { ...args, cart: secondCart.id })).AddOrder;
    const canceled = (await request('mutation($id:ID!){cancelCheckout(orderId:$id){id paymentStatus orderStatus inventoryStatus}}', { id: second.order })).cancelCheckout;
    assert.equal(canceled.inventoryStatus, "RELEASED"); assert.equal(canceled.orderStatus, "CANCELED");
    await request('mutation($id:ID!){cancelCheckout(orderId:$id){id}}', { id: second.order });
    assert.equal((await Product.findById(item.id)).reservedQuantity, 0);
    await request('mutation{logout}'); assert.ok(!jar.has("hs_customer_token")); assert.ok(jar.has("hs_staff_token"));
    await request('{currentCustomer{id}}', {}, "storefront", { expectedError: "UNAUTHENTICATED" });
    assert.equal((await request('{me{id}}', {}, "admin")).me.id, String(staff._id));
    t.diagnostic("Signed refund reconciled without false restocking; repeat cancellation released once; customer logout preserved staff session");
  } finally {
    if (http) { http.closeAllConnections(); await new Promise(resolve => http.close(resolve)); }
    await server?.stop();
    if (owned && mongoose.connection.readyState === 1 && await db.collection("ci_lease").findOne({ _id: lease })) await db.dropDatabase();
    await mongoose.disconnect();
    for (const key of Object.keys(process.env)) if (!(key in originalEnv)) delete process.env[key];
    Object.assign(process.env, originalEnv);
  }
});
