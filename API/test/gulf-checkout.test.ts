import stripeClient = require("../Services/stripeClient");
import { z } from "zod";
import { channel } from "node:diagnostics_channel";
import { fakeSession, type CheckoutOptions, type CheckoutParams, type FakeSession } from "./helpers/stripe";
import { disposableDatabase } from "./helpers/database";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { graphql } from "graphql";
import { buildSchema } from "../app";
import mongoose from "mongoose";
import { calculate, rule, PricingService, ShippingService } from "../Gulf/pricing";
import { delivery } from "../Gulf/address";
import { services } from "../Gulf";
import { BrandsGatewayClient } from "../Gulf/catalog";
import type { CreateOrder, SupplierCheckout, SupplierOrder } from "../Gulf/catalog/supplier";
import { PaymentService, type RefundCommand } from "../Gulf/returns";
import { applyPaymentEvent, applyTapEvent } from "../Services/paymentSettlement";
import { calculateCart } from "../Services/catalogPricing";
import Order = require("../Model/orderModel");
import Product = require("../Model/physicalProductModel");
import Transaction = require("../Model/transactionModel");

const lane = { carrier: "DHL", methodId: "express", shippingCents: 500, daysMin: 3, daysMax: 6, terms: "DAP", ownLabel: false } as const;
const config = rule.parse({
  country: "SA", fxMicros: 4_000_000, bufferBps: 0, markupBps: 2500, feeBps: 0,
  vatBps: 1500, dutyBps: 500, exemptionMinor: 0, customsNote: "Illustrative test estimates only",
  provider: "STRIPE", methods: ["CARD", "APPLE_PAY"], expiresAt: new Date(Date.now() + 3600000).toISOString(),
  lanes: [lane],
});
const sa = {
  firstName: "Buyer", lastName: "Test", phone: "+966555555555", country: "SA", city: "Riyadh", state: "Riyadh",
  shortAddress: "ABCD1234", street: "Test street", postalCode: "12345", locale: "ar", quantity: 2,
  requestKey: randomUUID(), productId: "a".repeat(24), quoteKey: "0".repeat(64),
};

test("six ISO currencies, delivery, grossed-up fees, VAT, exemption and own-label DDP", () => {
  for (const [country, currency] of Object.entries({ SA: "SAR", AE: "AED", KW: "KWD", QA: "QAR", BH: "BHD", OM: "OMR" })) {
    const policy = rule.parse({ ...config, country });
    const result = calculate(1000, 2, policy, policy.lanes[0]);
    assert.equal(result.currency, currency);
    const scale = ["KW", "BH", "OM"].includes(country) ? 1000 : 100;
    assert.equal(result.scale, scale);
    assert.equal(result.totalMinor, 120 * scale);
    assert.equal(result.dutyMinor, 6 * scale);
    assert.equal(result.taxMinor, 1890 * (scale / 100));
    const ddp = { ...lane, ownLabel: true, terms: "DDP", ddpCoverageRef: "DHL-TEST" } as const;
    assert.equal(calculate(1000, 2, policy, ddp).totalMinor, 14490 * (scale / 100));
    const exempt = calculate(1000, 2, { ...policy, exemptionMinor: 120 * scale + 1 }, lane);
    assert.equal(exempt.dutyMinor, 0);
    assert.equal(exempt.taxMinor, 18 * scale);
    assert.equal(calculate(1000, 2, { ...policy, feeBps: 1000, bufferBps: 800 }, lane).unitMinor, 60 * scale);
  }
  assert.equal(rule.safeParse({ ...config, lanes: [{ ...lane, terms: "DDP" }] }).success, false);
  assert.throws(() => calculate(Number.MAX_SAFE_INTEGER, 1, config, lane));
  assert.throws(() => calculate(1000, 1.5, config, lane));
});

test("default DAP excludes duties, DDP requires private carrier coverage and an enabled merchant label", t => {
  const prior = { ...process.env };
  t.after(() => { process.env = prior; });
  const { terms: _terms, ...unspecified } = lane;
  const standard = rule.parse({ ...config, lanes: [unspecified] });
  assert.equal(standard.lanes[0].terms, "DAP");
  assert.equal(calculate(1000, 2, standard, standard.lanes[0]).totalMinor, 12000);
  const ddp = { ...lane, terms: "DDP", ownLabel: true } as const;
  for (const patch of [{}, { ddpCoverageRef: "  " }, { ownLabel: false, ddpCoverageRef: "DHL-TEST" }]) {
    assert.equal(rule.safeParse({ ...config, lanes: [{ ...ddp, ...patch }] }).success, false);
  }
  assert.throws(() => calculate(1000, 2, standard, ddp), /coverage/);
  const covered = (ddpCoverageRef: string) => rule.parse({ ...config, lanes: [{ ...ddp, ddpCoverageRef }] });
  const item = { _id: sa.productId, bgCostCents: 1000, bgVendorId: 50, bgHsCode: "123456" };
  const shipping = new ShippingService();
  process.env.GULF_CUSTOM_LABELS_ENABLED = "false";
  assert.deepEqual(shipping.quotes(item, 2, covered("DHL-1")), []);
  process.env.GULF_CUSTOM_LABELS_ENABLED = "true";
  const [offer] = shipping.quotes(item, 2, covered("DHL-1"));
  assert.equal(offer.totalMinor, 14490);
  assert.equal("ddpCoverageRef" in offer, false);
  assert.notEqual(offer.key, shipping.quotes(item, 2, covered("DHL-2"))[0].key);
});

test("half-cent FX rounding is stable at the boundary, including three-decimal currencies", () => {
  for (const country of ["KW", "BH", "OM", "SA", "AE", "QA"]) {
    const policy = rule.parse({ ...config, country, markupBps: 0, fxMicros: 1_005_000 });
    const scale = ["KW", "BH", "OM"].includes(country) ? 1000 : 100;
    assert.equal(calculate(100, 1, policy, lane).unitMinor, 101 * (scale / 100));
    assert.equal(calculate(100, 1, { ...policy, fxMicros: 1_004_999 }, lane).unitMinor, scale);
  }
});

test("pricing expires, cannot be forged, and payment display depends on merchant, method and origin", t => {
  const prior = { ...process.env };
  t.after(() => { process.env = prior; });
  process.env.GULF_RATE_SA = JSON.stringify({ ...config, expiresAt: new Date(0).toISOString() });
  assert.throws(() => new PricingService().policy("SA"), /expired/);
  const shipping = new ShippingService();
  const item = { _id: sa.productId, bgCostCents: 500, bgVendorId: 50, bgHsCode: "123456" };
  Object.assign(process.env, { PAYMENTS_ENABLED: "true", GULF_TAP_ENABLED: "true", TAP_SECRET_KEY: "sk_test_offline",
    TAP_WEBHOOK_URL: "https://api.example/webhook/tap", TAP_CHECKOUT_HOST: "sandbox.tap.company",
    BG_STORE_ID: "23", BG_API_TOKEN: "offline", STRIPE_MODE: "test" });
  const policy = rule.parse({ ...config, provider: "TAP", methods: ["MADA","TABBY","TAMARA","KNET"] });
  const [quote] = shipping.quotes(item, 1, policy);
  assert.deepEqual(quote.methods, ["MADA", "TABBY", "TAMARA"]);
  assert.equal(quote.payable, true);
  assert.notEqual(quote.key, shipping.quotes(item, 2, policy)[0].key);
  assert.equal(shipping.quotes({ ...item, bgHsCode: "" }, 1, policy)[0].payable, false);
  assert.equal(shipping.quotes(item, 1, { ...policy, country: "KW", provider: "STRIPE" })[0].payable, false);
  assert.notEqual(quote.key, shipping.quotes({ ...item, bgReturnable: true }, 1, policy)[0].key);
  assert.equal(rule.safeParse({ ...policy, methods: ["CARD", "CARD"] }).success, false);
  for (const [key, invalid] of Object.entries({
    TAP_WEBHOOK_URL: "http://insecure.example", TAP_CHECKOUT_HOST: "sandbox.tap.company.example",
    TAP_SECRET_KEY: "sk_test_", BG_STORE_ID: "0", BG_API_TOKEN: " ",
  })) {
    const valid = process.env[key];
    process.env[key] = invalid;
    assert.equal(shipping.quotes(item, 1, policy)[0].payable, false, key);
    process.env[key] = valid;
  }
  Object.assign(process.env, { STRIPE_MODE: "live", APP_ENV: "production", LIVE_PAYMENTS_APPROVED: "true",
    STRIPE_SECRET_KEY: "offline", STRIPE_WEBHOOK_SECRET: "offline",
    GULF_DISPATCH_ENABLED: "false", BG_WRITES_APPROVED: "true", GULF_TRACKING_ENABLED: "true" });
  assert.equal(shipping.quotes(item, 1, config)[0].payable, false);
  process.env.GULF_DISPATCH_ENABLED = "true";
  assert.equal(shipping.quotes(item, 1, config)[0].payable, false);
  process.env.STRIPE_SECRET_KEY = "sk_live_offline";
  assert.equal(shipping.quotes(item, 1, config)[0].payable, false);
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_offline";
  assert.equal(shipping.quotes(item, 1, config)[0].payable, true);
  process.env.STRIPE_SECRET_KEY = "sk_test_offline";
  assert.equal(shipping.quotes(item, 1, config)[0].payable, false);
  process.env.STRIPE_SECRET_KEY = "sk_live_offline";
  process.env.BG_WRITES_APPROVED = "false";
  assert.equal(shipping.quotes(item, 1, config)[0].payable, false);
  assert.equal(shipping.quotes(item, 1, policy)[0].payable, false);
});

test("SA address and telephone validation cannot be bypassed with free text or amount fields", () => {
  assert.equal(delivery({ ...sa, shortAddress: "abcd1234" }).shortAddress, "ABCD1234");
  const kuwait = { ...sa, country: "KW", phone: "+96550000000", shortAddress: null };
  assert.equal(delivery(kuwait).country, "KW");
  assert.throws(() => delivery({ ...kuwait, postalCode: " - " }));
  assert.throws(() => delivery({ ...kuwait, shortAddress: sa.shortAddress }));
  for (const patch of [{ shortAddress: "" }, { shortAddress: "AAAA11AA" }, { postalCode: "-" },
    { phone: "+97112345678" }, { country: "UK" }, { amountMinor: 5 }, { firstName: " " }]) {
    assert.throws(() => delivery({ ...sa, ...patch }));
  }
});

function principal(role: "staff" | "customer") {
  const userId = String(new mongoose.Types.ObjectId());
  return { userId, principalType: role, user: { _id: userId, email: "buyer@example.test", role: "Admin", company: process.env.GULF_COMPANY_ID } };
}


test("complete Gulf GraphQL checkout → inventory → idempotent Stripe/Tap → private operations", {
  skip: process.env.RUN_DB_TESTS !== "true" && "Requires an isolated replica set", timeout: 45000,
}, async t => {
  const before = { ...process.env };
  t.after(() => { process.env = before; });
  Object.assign(process.env, {
    APP_ENV: "test", GULF_ENABLED: "true", GULF_DISPATCH_ENABLED: "false",
    GULF_COMPANY_ID: String(new mongoose.Types.ObjectId()), BG_VENDOR_IDS: "11", BG_STORE_ID: "1",
    BG_API_TOKEN: "offline", GULF_CATALOG_SOURCE: "REST", STRIPE_MODE: "test", PAYMENTS_ENABLED: "true",
    STRIPE_SECRET_KEY: "sk_test_offline", STRIPE_WEBHOOK_SECRET: "whsec_offline",
    FRONTEND_URL: "https://store.example", GULF_RATE_SA: JSON.stringify(config),
    GULF_RATE_KW: JSON.stringify({ ...config, country: "KW", provider: "TAP", methods: ["CARD", "KNET"] }),
    GULF_TAP_ENABLED: "true", TAP_SECRET_KEY: "sk_test_offline", TAP_CHECKOUT_HOST: "sandbox.tap.company",
    TAP_WEBHOOK_URL: "https://api.example/webhook/tap",
  });
  const api = await services();
  t.after(() => api.ctx.close());
  t.after(await disposableDatabase());
  const metric = z.object({ operation: z.string(), failed: z.boolean(), durationMs: z.number() });
  const measures: z.output<typeof metric>[] = [];
  const metrics = channel("highstyle.gulf.graphql");
  const observe = (value: unknown) => measures.push(metric.parse(value));
  metrics.subscribe(observe);
  t.after(() => { metrics.unsubscribe(observe); });
  const schema = await buildSchema();
  const admin = principal("staff"), buyer = principal("customer"), outsider = principal("customer");
  process.env.PLATFORM_ADMIN_IDS = admin.userId;
  const quoteRows = z.array(z.object({ key: z.string(), payable: z.boolean(), totalMinor: z.number() }));
  const checkout = z.object({ order: z.string(), paymentIntentClientSecret: z.string().nullable() });
  const journeyFields = z.object({ paymentStatus: z.string(), bgOrderId: z.string().nullable() });
  async function run(source: string, variableValues = {}, contextValue = {}, expected?: number): Promise<Record<string, unknown>> {
    const result = await graphql({ schema, source, variableValues, contextValue });
    if (expected) {
      const cause = result.errors?.[0].originalError;
      assert.ok(cause && "statusCode" in cause, JSON.stringify(result));
      assert.equal(cause.statusCode, expected, JSON.stringify(result));
      return {};
    }
    assert.equal(result.errors, undefined, JSON.stringify(result.errors));
    assert.ok(result.data);
    return result.data;
  }
  const supplier = api.ctx.get(BrandsGatewayClient);
  const sku = { description: "", SKU: "BG:shirt-S", title: "Test shirt", bgVendorId: 11, bgProductId: 5, bgVariationId: 6,
    bgCostCents: 1000, bgReturnable: true, bgHsCode: "610910", bgEan: "", stockQuantity: 4, sizes: ["S"], colors: [], images: [] };
  const catalogMock = t.mock.method(supplier, "catalog", async function* () { yield sku; });
  let available = false;
  t.mock.method(supplier, "recheck", async () => { if (!available) throw new Error("Unavailable"); return sku.stockQuantity; });
  const sync = "mutation { syncGulfCatalog { id count } }";
  await run(sync, {}, buyer, 403);
  assert.equal(z.object({ count: z.number() }).parse((await run(sync, {}, admin)).syncGulfCatalog).count, 1);
  const [item] = z.array(z.object({ id: z.string(), unitMinor: z.number(), availableQuantity: z.number() })).parse((await run('{ gulfCatalog(country:"SA"){ id unitMinor availableQuantity } }')).gulfCatalog);
  assert.equal(item.unitMinor, 5000);
  assert.equal(item.availableQuantity, 4);
  const product = await Product.findById(item.id).orFail();
  assert.throws(() => calculateCart([{ ProductID: item.id, quantity: 1 }], [product], []), /unavailable/);
  assert.equal(z.object({ total: z.number() }).parse((await run("{ physicalProducts { total } }")).physicalProducts).total, 0);
  const quotes = 'query($id:ID!,$country:String!){ gulfQuotes(productId:$id, country:$country, quantity:2){ key payable totalMinor } }';
  const [offer] = quoteRows.parse((await run(quotes, { id: item.id, country: "SA" })).gulfQuotes);
  assert.equal(offer.totalMinor, 12000);
  assert.equal(offer.payable, true);
  const start = "mutation($input:GulfCheckoutInput!){ startGulfCheckout(input:$input){order paymentIntentClientSecret} }";
  const input = { ...sa, productId: item.id, quoteKey: offer.key };
  const sessions = new Map<string, FakeSession>();
  t.mock.method(stripeClient, "getStripe", () => ({ checkout: { sessions: {
    create: async (params: CheckoutParams, { idempotencyKey }: CheckoutOptions) => {
      const livemode = process.env.STRIPE_MODE === "live";
      const session = { ...fakeSession(livemode ? "cs_simulated" : "cs_sandbox", params), livemode };
      sessions.set(idempotencyKey, session);
      return session;
    },
  } } }));
  await run(start, { input }, {}, 401);
  await run(start, { input: { ...input, paymentMethod: "TAMARA" } }, buyer, 409);
  await run(start, { input }, buyer, 409);
  assert.equal(await Order.countDocuments(), 0);
  available = true;
  const expiring = t.mock.method(supplier, "recheck", async () => {
    process.env.GULF_RATE_SA = JSON.stringify({ ...config, expiresAt: new Date(0).toISOString() });
    return sku.stockQuantity;
  });
  await run(start, { input }, buyer, 503);
  assert.equal(await Order.countDocuments(), 0);
  assert.equal(sessions.size, 0);
  expiring.mock.restore();
  process.env.GULF_RATE_SA = JSON.stringify(config);
  const response = await run(start, { input }, buyer);
  assert.deepEqual(await run(start, { input }, buyer), response);
  delete process.env.STRIPE_WEBHOOK_SECRET;
  await run(start, { input }, buyer, 503);
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_offline";
  assert.equal(sessions.size, 1);
  await run(start, { input: { ...input, city: "Another" } }, buyer, 409);
  const id = checkout.parse(response.startGulfCheckout).order;
  const held = await Order.findById(id).orFail();
  assert.deepEqual([held.deliveryDaysMin, held.deliveryDaysMax], [lane.daysMin, lane.daysMax]);
  assert.equal(held.shortAddress, sa.shortAddress);
  assert.equal(held.paymentProvider, "STRIPE");
  assert.equal((await Product.findById(item.id).orFail()).reservedQuantity, 2);
  const journey = 'query($id:ID!){gulfJourney(orderId:$id){paymentStatus canDispatch bgOrderId createdAt}}';
  assert.equal((await run(journey, { id }, outsider)).gulfJourney, null);
  const status = async () => journeyFields.parse((await run(journey, { id }, buyer)).gulfJourney).paymentStatus;
  const session = [...sessions.values()][0];
  const event = (type: string, object: object) => ({ id: "evt_" + type.replaceAll(".", "_"), type, livemode: false, data: { object } });
  await applyPaymentEvent(event("payment_intent.amount_capturable_updated", {
    id: "pi_capture", metadata: session.metadata, amount: 12000, amount_capturable: 12000, currency: "sar", status: "requires_capture",
  }));
  assert.equal(await status(), "AUTHORIZED");
  const paid = event("checkout.session.completed", { ...session, payment_status: "paid", payment_intent: "pi_capture" });
  await applyPaymentEvent(paid);
  assert.deepEqual(await applyPaymentEvent(paid), { duplicate: true });
  assert.equal(await status(), "CAPTURED");
  const sale = await Product.findById(item.id).orFail();
  assert.equal(sale.stockQuantity, 2);
  assert.equal(sale.bgSold, 0, "Test charges never enter the supplier dispatch queue");
  assert.equal(sale.reservedQuantity, 0);
  const operations = "{gulfOperations {bgOrderId canDispatch paymentStatus invoice}}";
  await run(operations, {}, buyer, 403);
  const [row] = z.array(journeyFields.extend({ canDispatch: z.boolean() })).parse((await run(operations, {}, admin)).gulfOperations);
  assert.equal(row.canDispatch, false);
  assert.equal(row.bgOrderId, String(held.bgOrderId));
  assert.equal(journeyFields.parse((await run(journey, { id }, buyer)).gulfJourney).bgOrderId, null);
  await applyPaymentEvent(event("charge.dispute.created", { amount: 12000, currency: "sar", payment_intent: "pi_capture" }));
  assert.equal(await status(), "DISPUTED");
  const [kuwait] = quoteRows.parse((await run(quotes, { id: item.id, country: "KW" })).gulfQuotes);
  const { shortAddress: _saOnly, ...withoutAddress } = input;
  const kw = { ...withoutAddress, requestKey: randomUUID(), quoteKey: kuwait.key, country: "KW", phone: "+96550000000" };
  const starts: string[] = [];
  const orderId = z.object({ _id: z.coerce.string().regex(/^[a-f0-9]{24}$/) });
  const tapMock = t.mock.method(api.tap, "start", async (heldOrder: unknown) => {
    starts.push(orderId.parse(heldOrder)._id);
    if (starts.length === 1) throw new Error("timeout");
    return { id: "chg_sandbox", url: "https://sandbox.tap.company/pay/" };
  });
  await assert.rejects(api.checkout.start(kw, buyer), /timeout/);
  const pending = await Order.findOne({ paymentProvider: "TAP" }).orFail();
  const { reconcileCheckout }: typeof import("../Services/reservationReconciliation") = require("../Services/reservationReconciliation");
  await assert.rejects(reconcileCheckout(pending, null, { cancel: true }), /reconciliation/);
  await assert.rejects(reconcileCheckout(pending, null), /reconciliation/);
  assert.equal(starts.length, 1);
  await Order.updateOne({ _id: pending._id }, { $set: { tapRetryAt: new Date(0) } });
  await reconcileCheckout(pending, null);
  assert.deepEqual(starts, [String(pending._id), String(pending._id)]);
  const tapId = checkout.parse((await run(start, { input: kw }, buyer)).startGulfCheckout).order;
  const tap = { id: "tap_chg_sandbox_CAPTURED", chargeId: "chg_sandbox", state: "CAPTURED",
    orderId: tapId, amountMinor: 120000, currency: "kwd" };
  await assert.rejects(applyTapEvent({ ...tap, currency: "sar" }), /mismatch/);
  await applyTapEvent(tap);
  assert.equal((await applyTapEvent(tap)).duplicate, true);
  assert.equal(checkout.parse((await run(start, { input: kw }, buyer)).startGulfCheckout).paymentIntentClientSecret, null);
  assert.equal(starts.length, 2);
  assert.equal((await Transaction.findOne({ order: tapId }).orFail()).transactionAmount, 120);
  assert.equal((await Product.findById(item.id).orFail()).stockQuantity, 0);
  await run(quotes, { id: item.id, country: "SA" }, buyer, 409);

  // The issuer callback can outrun the HTTP response that links the charge.
  await run(sync, {}, admin);
  tapMock.mock.mockImplementation(async (reserved: unknown) => {
    await applyTapEvent({ ...tap, id: "tap_chg_early_CAPTURED", chargeId: "chg_early", orderId: orderId.parse(reserved)._id });
    return { id: "chg_early", url: "https://sandbox.tap.company/pay/" };
  });
  const early = checkout.parse((await run(start, { input: { ...kw, requestKey: randomUUID() } }, buyer)).startGulfCheckout);
  assert.equal(early.paymentIntentClientSecret, null);
  assert.equal((await Order.findById(early.order).orFail()).paymentStatus, "PAID");
  assert.equal(await Transaction.countDocuments({ order: early.order }), 1);
  assert.ok(measures.some(m => m.operation === "startGulfCheckout" && m.failed));
  assert.ok(measures.some(m => m.operation === "syncGulfCatalog" && !m.failed && m.durationMs >= 0));
  await t.test("one Saudi purchase from simulated capture through split delivery and RMA settlement", async flow => {
    const saved = { ...process.env };
    flow.after(() => { process.env = saved; });
    const network = flow.mock.method(globalThis, "fetch", async () => assert.fail("Unexpected external request"));
    const refund = flow.mock.method(api.ctx.get(PaymentService), "refund", async (command: RefundCommand) => {
      assert.equal(command.intent, "pi_simulated");
      assert.equal(command.amount, 5000, "One unit, excluding original freight");
      assert.equal(command.allowCreate, true);
      return { id: "re_simulated", succeeded: true };
    });
    let remote: SupplierOrder | undefined;
    const post = flow.mock.method(supplier, "createOrder", async (body: CreateOrder) => {
      assert.equal(body.shipping.address_2, sa.shortAddress);
      assert.equal(body.line_items[0].quantity, 2);
      remote = { ...body, id: 501, status: "on_hold", tracking_info: [],
        shipping: { ...body.shipping, address_2: sa.shortAddress, state: sa.state, email: buyer.user.email } };
      return remote;
    });
    const freight: SupplierCheckout = {
      order_id: 501, status: "pending", currency: "EUR", payable: false, editable: false,
      totals: { total: "25.01", shipping: "5.01", duties: "0" },
      vendors: [{ id: sku.bgVendorId, selected_method: lane.methodId, own_label: false, labels: [],
        methods: [{ id: lane.methodId, label: "Express", cost: "5.00", own_label: false }] }],
    };
    flow.mock.method(supplier, "getCheckout", async () => freight);
    flow.mock.method(supplier, "getOrder", async () => { assert.ok(remote); return remote; });
    // Model a separate live-mode event entirely in the disposable database.
    // Never promote the test charges above or issue a supplier network request.
    Object.assign(process.env, {
      STRIPE_MODE: "live", STRIPE_SECRET_KEY: "sk_live_offline", APP_ENV: "production",
      LIVE_PAYMENTS_APPROVED: "true", GULF_DISPATCH_ENABLED: "true", GULF_TRACKING_ENABLED: "true", BG_WRITES_APPROVED: "true",
    });
    const customer = principal("customer");
    const [fresh] = quoteRows.parse((await run(quotes, { id: item.id, country: "SA" }, customer)).gulfQuotes);
    const orderId = checkout.parse((await run(start, {
      input: { ...input, requestKey: randomUUID(), quoteKey: fresh.key },
    }, customer)).startGulfCheckout).order;
    const payment = sessions.get("highstyle-checkout-" + orderId);
    assert.ok(payment?.livemode);
    assert.equal(await api.dispatch.dispatchPending(), 0);
    const capture = { id: "evt_simulated", type: "checkout.session.completed", livemode: true,
      data: { object: { ...payment, payment_status: "paid", payment_intent: "pi_simulated" } } };
    await applyPaymentEvent(capture);
    assert.deepEqual(await applyPaymentEvent(capture), { duplicate: true });
    assert.equal((await Product.findById(item.id).orFail()).bgSold, 2);
    process.env.GULF_RATE_SA = JSON.stringify({ ...config, lanes: [{ ...lane, shippingCents: 501 }] });
    const retry = "mutation($orderId:ID!){retryGulfDispatch(orderId:$orderId)}";
    assert.equal((await run(retry, { orderId }, admin)).retryGulfDispatch, false);
    assert.equal((await Order.findById(orderId).orFail()).dispatchError, "VERIFY_METHOD");
    freight.totals = { ...freight.totals, total: "25.00", shipping: "5.00" };
    assert.equal((await run(retry, { orderId }, admin)).retryGulfDispatch, true);
    assert.equal(post.mock.callCount(), 1);
    assert.ok(remote);
    const line = { ...remote.line_items[0], quantity: 1 };
    const parcel = { company: lane.carrier, vendor_id: sku.bgVendorId, url: "", line_items: [line] };
    remote.tracking_info = [
      { ...parcel, number: "FIRST501", status: "delivered" },
      { ...parcel, number: "SECOND501", status: "in_transit" },
    ];
    const poll = "mutation($orderId:ID!){pollGulfTracking(orderId:$orderId)}";
    const request = "mutation($input:GulfReturnInput!){ requestGulfReturn(input:$input){status deadline} }";
    const details = { orderId, reason: "SIZE", quantity: 1, unused: true, tags: true, packaging: true };
    assert.equal((await run(poll, { orderId }, admin)).pollGulfTracking, true);
    await run(request, { input: details }, customer, 409);
    remote.tracking_info[1].status = "delivered";
    assert.equal((await run(poll, { orderId }, admin)).pollGulfTracking, true);
    const delivered = await Order.findById(orderId).orFail();
    assert.ok(delivered.deliveredAt);
    assert.equal((await Product.findById(item.id).orFail()).bgSold, 0);
    const rma = z.object({ status: z.string(), deadline: z.string() }).parse((await run(request, { input: details }, customer)).requestGulfReturn);
    assert.equal(Date.parse(rma.deadline) - delivered.deliveredAt.getTime(), 14 * 86400000);
    const review = "mutation($input:GulfReviewInput!){reviewGulfReturn(input:$input){status}}";
    const action = async (action: string, extra = {}) => z.object({ status: z.string() }).parse(
      (await run(review, { input: { orderId, action, ...extra } }, admin)).reviewGulfReturn).status;
    assert.equal(await action("APPROVE", { rma: "RMA-501", address: "Warehouse 1" }), "APPROVED");
    const send = "mutation($input:GulfShipInput!){shipGulfReturn(input:$input){status}}";
    const dispatch = { orderId, carrier: "DHL", trackingNumber: "BACK00501" };
    await run(send, { input: dispatch }, customer);
    for (const step of ["VERIFY", "RECEIVE", "INSPECT", "INSPECT"]) await action(step);
    assert.equal(refund.mock.callCount(), 1);
    const settlement = { id: "evt_simulated_return", type: "charge.refunded", livemode: true, data: { object: {
      payment_intent: "pi_simulated", currency: payment.currency, amount: payment.amount_total, amount_refunded: 5000,
    } } };
    await applyPaymentEvent(settlement);
    assert.deepEqual(await applyPaymentEvent(settlement), { duplicate: true });
    const read = "query($orderId:ID!){gulfJourney(orderId:$orderId){paymentStatus refundedAmountMinor returnRequest{status refundId}}}";
    const completed = z.object({ paymentStatus: z.literal("PARTIALLY_REFUNDED"), refundedAmountMinor: z.literal(5000),
      returnRequest: z.object({ status: z.literal("REFUNDED"), refundId: z.null() }) });
    completed.parse((await run(read, { orderId }, customer)).gulfJourney);
    assert.equal((await Transaction.findOne({ order: orderId }).orFail()).transactionStatus, "PARTIALLY_REFUNDED");
    assert.equal(network.mock.callCount(), 0);
  });
  catalogMock.mock.mockImplementation(async function* () { throw new Error("private supplier details"); });
  await run(sync, {}, admin, 503);
  await run(sync, {}, admin, 429);
});

test("rate cache invalidates on change, malformed settings and the exact expiry instant", t => {
  const prior = { ...process.env };
  t.after(() => { process.env = prior; });
  const pricing = new PricingService();
  const now = Date.now();
  t.mock.method(Date, "now", () => now);
  const fresh = { ...config, expiresAt: new Date(now + 1000).toISOString() };
  process.env.GULF_RATE_SA = JSON.stringify(fresh);
  const first = pricing.policy("SA");
  assert.equal(pricing.policy("SA"), first);
  assert.ok([first, first.lanes, first.methods, first.lanes[0]].every(Object.isFrozen));
  process.env.GULF_RATE_SA = "{";
  assert.throws(() => pricing.policy("SA"), /Invalid shipping/);
  process.env.GULF_RATE_SA = JSON.stringify({ ...fresh, markupBps: 3000 });
  assert.equal(pricing.policy("SA").markupBps, 3000);
  t.mock.method(Date, "now", () => now + 1000);
  assert.throws(() => pricing.policy("SA"), /expired/);
});
