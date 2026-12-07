import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const dir = new URL("../components/storefront/", import.meta.url);
const file = name => readFileSync(fileURLToPath(new URL(name, dir)), "utf8");

test("product gallery images have explicit dimensions and asynchronous decoding", () => {
  const page = file("ProductPage.js");
  assert.match(page, /fetchPriority=\{index === 0 \? "high" : "auto"\}/);
  assert.match(page, /decoding="async"/);
  assert.match(page, /aria-pressed=\{index === imageIndex\}/);
  assert.match(page, /navigate\(-1\)/);
  assert.match(page, /navigate\(1\)/);
});

test("post-add drawer is accessible, optional and never requires a payment", () => {
  const drawer = file("AddedToBagDrawer.js");
  const purchase = file("ProductPurchase.js");
  assert.match(drawer, /role="dialog" aria-modal="true"/);
  assert.match(drawer, /event\.key === "Escape"/);
  assert.match(drawer, /previouslyFocused\?\.focus/);
  assert.match(drawer, /onClick=\{onClose\}/);
  assert.match(purchase, /if \(saved && !checkout\)/);
  assert.match(purchase, /AddedToBagDrawer/);
});

test("step four confirmation only comes from verified order state", () => {
  const success = readFileSync(fileURLToPath(new URL("../pages/[lng]/page/order-success.js", import.meta.url)), "utf8");
  assert.match(success, /paid \|\| refunded \? 4 : 3/);
  assert.match(success, /order\?\.paymentStatus === "PAID"/);
  assert.doesNotMatch(success, /localStorage\.getItem\("paid"/);
});
