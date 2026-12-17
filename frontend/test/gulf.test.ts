import test from "node:test";
import assert from "node:assert/strict";
import { destination, nextAttempt, paymentOptions, paymentSelection, returnTime, tapDestination } from "../components/gulf/presentation.ts";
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
