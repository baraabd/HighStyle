import test from "node:test";
import assert from "node:assert/strict";
import { pairedOrigin, isPreviewProduct, type PreviewProduct } from "../../shared/productPreview.ts";

test("preview origin pairing only defaults to the matching loopback hostname and port", () => {
  assert.equal(pairedOrigin(undefined, "http://localhost:3001", 3000), "http://localhost:3000");
  assert.equal(pairedOrigin("", "http://127.0.0.1:3000", 3001), "http://127.0.0.1:3001");
  const admin = "https://admin.example";
  assert.equal(pairedOrigin(undefined, admin, 3000), null);
  assert.equal(pairedOrigin("https://store.example", admin, 3000), "https://store.example");
  for (const input of ["*", "https://store.example/path", "http://store.example", "https://user@store.example",
    "http://localhost:3000", "https://store.example?share=1"]) {
    assert.equal(pairedOrigin(input, admin, 3000), null);
  }
});

test("preview messages must carry a usable product and bounded discount", () => {
  const product: PreviewProduct = {
    id: "p", SKU: "A", title: "Coat", description: null, category: null,
    status: "Available", availableQuantity: 1, price: 19, discount: 25,
    images: [], colors: ["Blue"], sizes: ["S"],
  };
  assert.equal(isPreviewProduct(product), true);
  for (const value of [null, {}, { ...product, discount: -1 }, { ...product, discount: NaN },
    { ...product, sizes: [null] }, { ...product, category: { name: 7 } }, { ...product, images: {} }]) {
    assert.equal(isPreviewProduct(value), false);
  }
});
