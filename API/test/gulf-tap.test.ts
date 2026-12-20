import type { TapEvent } from "../Gulf/tap/contracts";
import type { RefundCommand } from "../Gulf/payment";
import { z } from "zod";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { TapProvider } from "../Gulf/tap";
import settlement = require("../Services/paymentSettlement");
import Order = require("../Model/orderModel");

const id = "1".repeat(24);
const returnId = "2".repeat(24);
const order = {
  _id: id, amountMinor: 2340, currency: "kwd", paymentProvider: "TAP",
  checkoutSuccessUrl: "https://shop.example/ar/page/order-success?order_id=" + id,
  recipientFirst: "Example", recipientLast: "Buyer", phone: "+96551234567",
  checkoutEmail: "buyer@example.test",
};
const charge = {
  object: "charge", id: "chg_test", live_mode: false, status: "CAPTURED", currency: "KWD", amount: 2.34,
  reference: { order: id, transaction: "hs_" + id, payment: "pay_1" },
  transaction: { created: "1698392202943" },
};
const issued = {
  ...charge, status: "INITIATED",
  transaction: { ...charge.transaction, url: "https://sandbox.tap.company/pay/123" },
};
const refund = {
  object: "refund", id: "re_test", charge_id: charge.id, live_mode: false, amount: 1.2,
  created: "1698392210000", status: "REFUNDED", currency: "KWD",
  reference: { merchant: returnId, payment: "pay_2", gateway: "gateway" },
};
const command: RefundCommand = {
  provider: "TAP", orderId: id, paidMinor: order.amountMinor, reference: returnId, intent: charge.id, amount: 1200, currency: "kwd",
  startedAt: new Date(), allowCreate: true,
};

const posted = z.object({
  reference: z.object({ idempotent: z.string() }),
  source: z.object({ id: z.string() }).optional(),
  amount: z.number(),
  customer: z.object({ phone: z.object({ country_code: z.string(), number: z.string() }) }).optional(),
});

function sandbox(t: import("node:test").TestContext, responses: unknown[] = []) {
  const values = {
    TAP_SECRET_KEY: "sk_test_offline", TAP_CHECKOUT_HOST: "sandbox.tap.company",
    TAP_WEBHOOK_URL: "https://api.example/tap", GULF_TAP_ENABLED: "true",
    PAYMENTS_ENABLED: "true", STRIPE_MODE: "test",
  };
  const old = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]));
  Object.assign(process.env, values);
  t.after(() => {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const calls: { url: string; method?: string; headers: Headers; redirect?: string; data: unknown }[] = [];
  const events: TapEvent[] = [];
  t.mock.method(global, "fetch", async (url: string, init: RequestInit) => {
    const data: unknown = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ url, method: init.method, redirect: init.redirect, headers: new Headers(init.headers), data });
    return Response.json(responses.shift() ?? null);
  });
  t.mock.method(settlement, "applyTapEvent", async (event: TapEvent) => { events.push(event); });
  return { calls, events, service: new TapProvider() };
}

function signature(message: string) {
  return createHmac("sha256", "sk_test_offline").update(message).digest("hex");
}
const signedCharge = signature("x_idchg_testx_amount2.340x_currencyKWDx_gateway_reference" +
  "x_payment_referencepay_1x_statusCAPTUREDx_created1698392202943");
const signedRefund = signature("x_idre_testx_amount1.200x_currencyKWDx_gateway_referencegateway" +
  "x_payment_referencepay_2x_statusREFUNDEDx_created1698392210000");

test("Tap hosted checkout reuses one reference and sends major units, language and verified phone", async t => {
  const { calls, service } = sandbox(t, [issued, issued]);
  assert.deepEqual(await service.start(order), { id: charge.id, url: issued.transaction.url });
  await service.start(new Order(order));
  assert.equal(calls[0].url, "https://api.tap.company/v2/charges/");
  assert.deepEqual(calls[0].data, calls[1].data);
  assert.equal(posted.parse(calls[0].data).reference.idempotent, "hs_" + id);
  assert.equal(posted.parse(calls[0].data).source?.id, "src_all");
  assert.equal(posted.parse(calls[0].data).amount, 2.34);
  assert.equal(calls[0].headers.get("lang_code"), "ar");
  assert.equal(calls[0].redirect, "error");
  assert.deepEqual(posted.parse(calls[0].data).customer?.phone, { country_code: "965", number: "51234567" });
});

test("Tap disabled, live keys, expired retry windows and lookalike domains all fail closed", async t => {
  const bad = { ...issued, transaction: { ...issued.transaction, url: "https://sandbox.tap.company.example/" } };
  const { calls, service } = sandbox(t, [bad, { ...issued, live_mode: true }, { ...issued, amount: 2.3411 }]);
  await assert.rejects(service.start(order), /address/);
  await assert.rejects(service.start(order), /transaction/);
  await assert.rejects(service.start(order), /precision/);
  await assert.rejects(service.start({ ...order, checkoutCreateStartedAt: new Date(0) }), /reconciliation/);
  process.env.TAP_WEBHOOK_URL = "not-a-url";
  await assert.rejects(service.start(order), /unavailable/);
  process.env.TAP_WEBHOOK_URL = "https://api.example/tap";
  process.env.TAP_SECRET_KEY = "sk_live_invalid";
  await assert.rejects(service.start(order), /unavailable/);
  process.env.GULF_TAP_ENABLED = "false";
  await assert.rejects(service.start(order), /unavailable/);
  process.env.TAP_SECRET_KEY = "sk_test_offline";
  await assert.rejects(service.start(order), /unavailable/);
  assert.equal(calls.length, 3);
});

test("Tap rejects unsigned or malformed callbacks before I/O, then matches authenticated charge references", async t => {
  const { calls, events, service } = sandbox(t, [charge, charge, charge, { ...charge, status: "FAILED" }]);
  await assert.rejects(service.webhook(charge, "x"), /callback/);
  await assert.rejects(service.webhook(charge, "0".repeat(64)), /signature/);
  await assert.rejects(service.webhook({ ...charge, amount: 1.02 }, signedCharge), /signature/);
  assert.equal(calls.length, 0);
  await service.webhook(charge, signedCharge);
  await service.webhook(charge, signedCharge);
  assert.equal(calls[0].headers.get("Authorization"), "Bearer sk_test_offline");
  assert.equal(calls[0].url, "https://api.tap.company/v2/charges/chg_test");
  assert.deepEqual(events[0], {
    id: "tap_chg_test_CAPTURED", state: "CAPTURED", orderId: id,
    chargeId: charge.id, currency: "kwd", amountMinor: 2340,
  });
  assert.deepEqual(events[0], events[1]);
  await assert.rejects(service.webhook({ ...charge, reference: { ...charge.reference, order: returnId } }, signedCharge), /match/);
  await assert.rejects(service.webhook(charge, signedCharge), /status/);
  assert.equal(events.length, 2);
});

test("Tap polling leaves pending reservations untouched and distinguishes authorization from capture", async t => {
  const responses = ["INITIATED", "AUTHORIZED", "DECLINED", "CAPTURED", "CAPTURED"].map(status => ({ ...charge, status }));
  const { events, service } = sandbox(t, responses);
  const local = { ...order, checkoutSessionId: charge.id };
  for (let i = 0; i < 4; i++) await service.reconcile(local);
  assert.deepEqual(events.map(event => event.state), ["AUTHORIZED", "FAILED", "CAPTURED"]);
  await assert.rejects(service.reconcile({ ...local, currency: "sar" }), /match/);
  assert.equal(events.length, 3);
});

test("Tap partial refund requires a fresh charge and refund receipt, and shares its event key with the webhook", async t => {
  const { events, calls, service } = sandbox(t, [charge, refund, refund, refund, charge]);
  assert.deepEqual(await service.refund(command), { id: refund.id, succeeded: true });
  assert.equal(posted.parse(calls[1].data).reference.idempotent, "hs_return_" + returnId);
  assert.equal(posted.parse(calls[1].data).amount, 1.2);
  assert.equal(calls[2].url, "https://api.tap.company/v2/refunds/re_test");
  await service.webhook(refund, signedRefund);
  assert.deepEqual(events[0], events[1]);
  assert.deepEqual(events[0], {
    id: "tap_re_test_REFUNDED", orderId: id, chargeId: charge.id, currency: "kwd",
    state: "REFUNDED", amountMinor: 2340, refundMinor: 1200, refundId: refund.id, returnId,
  });
});

test("Tap pending refunds, incorrect references, and retries outside the guarantee never create a second refund", async t => {
  const { events, calls, service } = sandbox(t, [
    charge, { ...refund, status: "ACCEPTED" }, charge, { ...refund, amount: 1.1 }, charge, charge,
  ]);
  assert.deepEqual(await service.refund({ ...command, refundId: refund.id }), { id: refund.id, succeeded: false });
  await assert.rejects(service.refund({ ...command, refundId: refund.id }), /reconciliation/);
  await assert.rejects(service.refund({ ...command, startedAt: new Date(0) }), /reconciliation/);
  await assert.rejects(service.refund({ ...command, allowCreate: false }), /Reconcile/);
  assert.equal(calls.filter(call => call.method === "POST").length, 0);
  assert.equal(events.length, 0);
});

test("Tap rejects a different original amount or an uncaptured charge before posting a refund", async t => {
  const { calls, events, service } = sandbox(t, [charge, charge, charge, { ...charge, status: "AUTHORIZED" }]);
  for (const patch of [{ paidMinor: 2339 }, { paidMinor: 2341 }, { amount: 2341 }, {}]) {
    await assert.rejects(service.refund({ ...command, ...patch }), /original payment/);
  }
  assert.equal(calls.length, 4);
  assert.ok(calls.every(call => call.method === "GET"));
  assert.equal(events.length, 0);
});

test("Tap validates the original order before refund submission and uses two decimals for SAR", async t => {
  const local = { ...charge, amount: 2.3, currency: "SAR" };
  const { calls, events, service } = sandbox(t, [charge, local]);
  await assert.rejects(service.refund({ ...command, orderId: "3".repeat(24) }), /original payment/);
  const hash = signature("x_idchg_testx_amount2.30x_currencySARx_gateway_reference" +
    "x_payment_referencepay_1x_statusCAPTUREDx_created1698392202943");
  await service.webhook(local, hash);
  assert.equal(events[0].currency, "sar");
  assert.equal(events[0].amountMinor, 230);
  assert.equal(calls.filter(call => call.method === "POST").length, 0);
});

test("Tap issues distinct merchant-approved installment sources", async t => {
  const sar = { ...issued, currency: "SAR", amount: 23.4 };
  const { calls, service } = sandbox(t, [sar, sar]);
  for (const paymentMethod of ["TAMARA", "TABBY"]) {
    await service.start({ ...order, currency: "sar", paymentMethod, phone: "+966555555555" });
  }
  assert.deepEqual(calls.map(call => posted.parse(call.data).source?.id), ["src_tamara", "src_tabby.installement"]);
});
