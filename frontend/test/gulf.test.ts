import test from "node:test";
import assert from "node:assert/strict";
import { canPay, destination, nextAttempt, paymentOptions, paymentSelection, returnState, returnTime, tapDestination } from "../components/gulf/presentation.ts";
import type { Journey, Quote, ReturnDetails } from "../components/gulf/operations.ts";
import { currencyScale, formatMoney, secureLink } from "../components/storefront/commerce.ts";

test("Gulf amounts retain the currency's minor unit through confirmation", () => {
  for (const currency of ["KWD", "BHD", "OMR"]) {
    assert.equal(currencyScale(currency), 1000);
    assert.match(formatMoney(123456 / currencyScale(currency), "en", currency), /123\.456/);
    assert.match(formatMoney(10.5, "en", currency), /10\.500/);
  }
  for (const currency of ["SAR", "QAR", "AED", "USD"]) {
    assert.equal(currencyScale(currency), 100);
    assert.match(formatMoney(10.5, "en", currency), /10\.50/);
  }
});

test("only one of six supported delivery regions can seed a quote", () => {
  for (const value of ["SA", "AE", "KW", "QA", "BH", "OM"]) assert.equal(destination(value), value);
  for (const value of ["", "se", "USD", ["KW"], undefined]) assert.equal(destination(value), "SA");
});

test("return clock uses the server deadline even across a daylight-saving boundary", () => {
  const end = "2026-03-29T04:30:00+02:00";
  const now = Date.parse("2026-03-29T01:30:00+01:00");
  assert.deepEqual(returnTime(end, now), { days: 0, hours: 2, minutes: 0 });
  assert.deepEqual(returnTime(end, Date.parse(end) - 1), { days: 0, hours: 0, minutes: 1 });
  for (const deadline of [end, null, "invalid"]) assert.equal(returnTime(deadline, Date.parse(end)), null);
});

const deadline = "2026-03-15T12:00:00.000Z";
const approved: ReturnDetails = {
  status: "APPROVED", quantity: 1, deadline, rma: "RMA-1", address: "Warehouse", labelUrl: null,
  deductionMinor: 0, refundMinor: 12_500, reviewNote: null, carrier: null, trackingNumber: null,
};
const journey: Journey = {
  orderId: "a".repeat(24), paymentStatus: "CAPTURED", quantity: 1, currency: "SAR", scale: 100,
  deliveredAt: "2026-03-01T12:00:00.000Z", returnDeadline: deadline, returnable: true, shipments: [], returnRequest: approved,
};

test("return approval never extends either dispatch deadline, and history survives expiry", () => {
  const end = Date.parse(deadline);
  const open = returnState(journey, end - 1);
  assert.ok(typeof open === "object" && open.dispatch);
  assert.equal(returnState(journey, end), "closed");
  for (const invalid of ["invalid", "2026-03-15T11:00:00Z"]) {
    assert.equal(returnState({ ...journey, returnDeadline: invalid }, end - 1), "closed");
    assert.equal(returnState({ ...journey, returnRequest: { ...approved, deadline: invalid } }, end - 1), "closed");
  }
  for (const status of ["SHIPPED", "VERIFIED", "RECEIVED", "REFUND_PENDING", "REFUNDED", "REJECTED"]) {
    assert.equal(returnState({ ...journey, returnRequest: { ...approved, status } }, end + 1), "history");
  }
});

test("only complete, eligible approvals can expose dispatch instructions", () => {
  const now = Date.parse(deadline) - 1;
  for (const returnRequest of [null, { ...approved, status: "REQUESTED" }, approved]) {
    const order = { ...journey, returnRequest };
    for (const paymentStatus of ["AUTHORIZED", "PARTIALLY_REFUNDED", "REFUNDED"]) {
      assert.equal(returnState({ ...order, paymentStatus }, now), "unpaid");
    }
    assert.equal(returnState({ ...order, paymentStatus: "DISPUTED" }, now), "review");
    assert.equal(returnState({ ...order, returnable: false }, now), "excluded");
    assert.equal(returnState({ ...order, deliveredAt: null }, now), "undelivered");
    const state = returnState(order, now);
    assert.ok(typeof state === "object" && state.dispatch === (returnRequest === approved));
  }
  for (const missing of [{ address: null }, { rma: " " }, { refundMinor: null }, { deductionMinor: 100 }]) {
    assert.equal(returnState({ ...journey, returnRequest: { ...approved, ...missing } }, now), "incomplete");
  }
});

test("checkout requires eligible methods, known delivery terms and destination settlement units", () => {
  const quote: Quote = {
    key: "key", carrier: "DHL", daysMin: 1, daysMax: 3, terms: "DAP", payable: true, currency: "SAR", scale: 100,
    methods: ["CARD"], customsNote: null, unitMinor: 10000, shippingMinor: 500, taxMinor: 100, dutyMinor: 0, totalMinor: 10500,
  };
  assert.ok(canPay(quote, "SA"));
  assert.ok(canPay({ ...quote, terms: "DDP", totalMinor: 10600, methods: ["TAMARA"] }, "SA"));
  assert.ok(canPay({ ...quote, currency: "KWD", scale: 1000 }, "KW"));
  for (const invalid of [{ payable: false }, { terms: "unknown" }, { currency: "QAR" }, { scale: 1000 }, { methods: ["unknown"] }, { methods: [] }]) {
    assert.equal(canPay({ ...quote, ...invalid }, "SA"), false);
  }
});

test("tracking and evidence links disallow credentials, script URLs and relative paths", () => {
  for (const url of ["https://user:pw@example.org", "//example.org", "http://example.org", "javascript:void(0)", "https:invalid", "/relative", undefined]) {
    assert.equal(secureLink(url), null);
  }
  assert.equal(secureLink("https://example.org/photo"), "https://example.org/photo");
});

test("Tap redirects require the configured merchant checkout host and HTTPS", () => {
  const host = "checkout.tap.company";
  assert.equal(tapDestination("https://" + host + "/abc", host), "https://" + host + "/abc");
  for (const value of ["https://other.tap.company", "http://" + host, "https://" + host + ":444", "https://" + host + ".example.org", "https://x@" + host, null]) {
    assert.equal(tapDestination(value, host), null);
  }
  for (const configured of ["example.org", "eviltap.company", "*.tap.company", "tap.company", ""]) {
    assert.equal(tapDestination("https://" + configured, configured), null);
  }
  assert.equal(tapDestination("https://" + host), null);
});

test("retries reuse the request key for identical checkout data and rotate on edits", () => {
  const first = nextAttempt(null, "same");
  assert.equal(nextAttempt(first, "same").key, first.key);
  assert.notEqual(nextAttempt(first, "changed").key, first.key);
});

test("standard checkout omits the payment override and instalments require an eligible quote", () => {
  const methods = ["MADA", "TABBY", "CARD", "TAMARA", "TABBY"];
  assert.deepEqual(paymentOptions(methods), { standard: ["CARD", "MADA"], deferred: ["TABBY", "TAMARA"] });
  assert.deepEqual(paymentSelection(methods, ""), {});
  assert.deepEqual(paymentSelection(["CARD"], null), {});
  for (const paymentMethod of ["TABBY", "TAMARA"]) {
    assert.deepEqual(paymentSelection(methods, paymentMethod), { paymentMethod });
    assert.throws(() => paymentSelection(["CARD"], paymentMethod));
    assert.throws(() => paymentSelection([paymentMethod], null));
  }
  assert.throws(() => paymentSelection(methods, "https://evil.example/"));
  assert.throws(() => paymentSelection([], ""));
});

test("display scale retains legacy non-Gulf currencies while reusing Gulf settlement scales", () => {
  assert.equal(currencyScale("kwd"), 1000);
  assert.equal(currencyScale("JPY"), 1);
  assert.equal(Number.isNaN(currencyScale("invalid")), true);
});
