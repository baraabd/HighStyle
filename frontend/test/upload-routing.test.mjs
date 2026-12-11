import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { imageSource } from "../components/storefront/commerce.mjs";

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
