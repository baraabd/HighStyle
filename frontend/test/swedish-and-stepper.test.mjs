import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import svCommerceCopy from "../components/storefront/svCommerceCopy.mjs";

test("Swedish commerce text covers all 179 English keys without overriding existing Swedish keys", () => {
  const file = readFileSync(fileURLToPath(new URL("../components/storefront/useStoreText.js", import.meta.url)), "utf8");
  const en = file.split("const en = {")[1]?.split("const ar = {")[0];
  const sv = file.split("const sv = {")[1]?.split("const fr = {")[0];
  assert.ok(en && sv);
  const keys = text => [...text.matchAll(/(?:^|[\s,])([A-Za-z][A-Za-z0-9_]*)\s*:/g)].map(item => item[1]);
  const existing = new Set(keys(sv));
  const missing = keys(en).filter(key => !existing.has(key));
  assert.equal(keys(en).length, 179);
  assert.deepEqual(missing.filter(key => !Object.hasOwn(svCommerceCopy, key)), []);
  assert.deepEqual(Object.keys(svCommerceCopy).filter(key => existing.has(key)), []);
  assert.equal(svCommerceCopy.createTitle, "Skapa ditt konto");
  assert.equal(svCommerceCopy.cartIntro, "Din varukorg");
});

test("mobile checkout step labels are text and skip link is keyboard-only", () => {
  const css = readFileSync(fileURLToPath(new URL("../styles/commerce-redesign.css", import.meta.url)), "utf8");
  assert.match(css, /\.hs-checkout-progress li \.hs-progress-label>span:last-child/);
  assert.match(css, /\.hs-skip:focus-visible/);
  assert.match(css, /grid-template-columns:74px minmax\(0,1fr\)/);
});
