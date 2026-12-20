import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// Initialize the same AsyncLocalStorage context as the Next.js server before loading its route helpers.
import "next/dist/server/node-environment-baseline.js";
import routes from "next/experimental/testing/server.js";
import config from "../next.config.ts";
import { imageSource } from "../components/storefront/commerce.ts";

test("uploaded product images bypass locale redirects while HTML pages keep locale routing", () => {
  const source = readFileSync(new URL("../proxy.ts", import.meta.url), "utf8");
  const matcher = source.match(/matcher:\s*\[\s*"([^"]+)"/)?.[1];
  assert.ok(matcher);
  const route = new RegExp(`^${matcher}$`);
  for (const path of ["/uploads/product.jpg", "/uploads/collection/product.jpg", "/api/graphql", "/assets/images/logo.png", "/_next/static/main.js"]) assert.equal(route.test(path), false, path);
  for (const path of ["/ar", "/en/product-details/123", "/page/account/login", "/uploads-guide"]) assert.equal(route.test(path), true, path);
});
test("uploaded image URLs use the same-origin rewrite rather than a stale legacy API variable", () => {
  const before = process.env.NEXT_PUBLIC_API_KEY;
  try {
    process.env.NEXT_PUBLIC_API_KEY = "https://retired-api.example.invalid";
    assert.equal(imageSource("/uploads/product.jpg"), "/uploads/product.jpg");
    assert.equal(imageSource("/uploads/product.jpg", "https://cdn.example/"), "https://cdn.example/uploads/product.jpg");
  } finally { if (before === undefined) delete process.env.NEXT_PUBLIC_API_KEY; else process.env.NEXT_PUBLIC_API_KEY = before; }
});

test("bookmarks reach canonical views with locale and query intact, without intercepting product identifiers", async () => {
  const cases = [
    ["ar/page/account/common/cart-page", "ar/page/account/cart"],
    ["en/page/account/login-auth", "en/page/account/login"],
    ["sv/shop/left_sidebar", "sv/shop"],
    ["fr/product-details/product/leftSidebarPage", "fr/product-details"],
    ["ar/product-details/image_swatch", "ar/product-details"],
    ["pt/page/compare-2", "pt/page/compare"],
  ];
  const id = "a".repeat(24);
  for (const [source, expected] of cases) {
    const url = new URL("/" + source, "https://shop.example");
    url.searchParams.set("id", id);
    const response = await routes.unstable_getResponseFromNextConfig({ url: url.href, nextConfig: config });
    const target = routes.getRewrittenUrl(response);
    assert.ok(target, source);
    const destination = new URL(target);
    assert.equal(destination.pathname, "/" + expected);
    assert.equal(destination.searchParams.get("id"), id);
    assert.equal(destination.origin, url.origin);
  }
  const product = await routes.unstable_getResponseFromNextConfig({
    url: "https://shop.example/ar/product-details/" + id, nextConfig: config,
  });
  assert.equal(routes.getRewrittenUrl(product), null);
});
