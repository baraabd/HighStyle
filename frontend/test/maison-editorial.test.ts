import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("editorial styles are loaded after the existing storefront stylesheet", () => {
  const app = read("../pages/_app.tsx");
  assert.ok(app.indexOf("styles/storefront.css") < app.indexOf("styles/maison-editorial.css"));
});
test("design tokens, mobile and reduced-motion behavior are present", () => {
  const css = read("../styles/maison-editorial.css");
  for (const token of ["#FAF9F6", "#0E0E0E", "#C5A059", "prefers-reduced-motion", ".hs-product-card"]) {
    assert.ok(css.includes(token), token);
  }
});
test("cart, search and product detail remain real application integrations", () => {
  const header = read("../components/storefront/StoreHeader.tsx");
  const card = read("../components/storefront/ProductCard.tsx");
  assert.match(header, /GET_CART/);
  assert.match(header, /router\.push/);
  assert.match(card, /availableUnits/);
  assert.match(card, /data-testid="add-to-cart"/);
});
