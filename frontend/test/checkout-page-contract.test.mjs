import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

test("cart steps retain provider-only payment and never display raw card inputs", () => {
  const cart = readFileSync(fileURLToPath(new URL("../pages/[lng]/page/account/common/cart-page.js", import.meta.url)), "utf8");
  assert.match(cart, /<CheckoutProgress current=\{step\}/);
  assert.match(cart, /nextCheckoutStep\(step/);
  assert.match(cart, /step === 1 && <div className="hs-card hs-cart-items"/);
  assert.match(cart, /step === 2 && <section className="hs-card hs-address"/);
  assert.match(cart, /step === 3 && <section className="hs-card hs-stage-panel"/);
  assert.match(cart, /checkoutDestination\(result\.data\?\.AddOrder/);
  assert.match(cart, /window\.location\.assign\(destination\)/);
  assert.doesNotMatch(cart, /card-number|cvv|cardNumber|creditCard/i);
});

test("checkout is gated only at the payment handoff, not earlier review steps", () => {
  const cart = readFileSync(fileURLToPath(new URL("../pages/[lng]/page/account/common/cart-page.js", import.meta.url)), "utf8");
  assert.match(cart, /\(step === 3 && !checkoutEnabled\)/);
  assert.match(cart, /if \(step === 3\) return beginCheckout\(\)/);
  assert.match(cart, /addressRequired/);
});
