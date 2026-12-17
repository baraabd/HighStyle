"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { availableQuantity } = require("../Domain/inventory");
const { calculateCart } = require("../Services/catalogPricing");
const id = "111111111111111111111111";
const product = {
  _id: id, title: "Catalog title", status: "Available", price: 12.34,
  discount: 0, stockQuantity: 10, reservedQuantity: 2, colors: ["black"], sizes: ["M", "L"],
};
const line = { ProductID: id, quantity: 2, color: "black", size: "M" };

test("pure availability preserves all bounded integer stock/hold combinations", () => {
  for (let stockQuantity = 0; stockQuantity <= 30; stockQuantity++) {
    for (let reservedQuantity = 0; reservedQuantity <= 30; reservedQuantity++) {
      assert.equal(availableQuantity({ stockQuantity, reservedQuantity }), Math.max(0, stockQuantity - reservedQuantity));
    }
  }
  assert.equal(availableQuantity({ stockQuantity: Number.MAX_SAFE_INTEGER }), Number.MAX_SAFE_INTEGER);
});

test("invalid inventory never becomes available stock", () => {
  for (const value of [-1, 0.1, NaN, Infinity, "4", {}, [], Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(availableQuantity({ stockQuantity: value }), 0);
    assert.equal(availableQuantity({ stockQuantity: 5, reservedQuantity: value }), 0);
  }
  for (const value of [null, undefined, {}]) assert.equal(availableQuantity(value), 0);
});

test("pricing uses catalog data and does not mutate cart or inventory snapshots", () => {
  const catalog = Object.freeze({ ...product, images: Object.freeze(["/uploads/product.jpg"]) });
  const input = Object.freeze({ ...line, title: "tampered", price: 0.01 });
  const priced = calculateCart([input], [catalog], []);
  assert.equal(priced.amountMinor, 2468);
  assert.equal(priced.products[0].title, product.title);
  assert.equal(priced.products[0].price, product.price);
  assert.equal(catalog.stockQuantity, 10);
  assert.equal(catalog.reservedQuantity, 2);
  assert.equal(input.title, "tampered");
});

test("aggregate reservation behavior is preserved until the separate variant migration", () => {
  assert.throws(() => calculateCart([
    { ...line, quantity: 5 }, { ...line, quantity: 4, size: "L" },
  ], [product], []), error => error.statusCode === 409);
  assert.equal(calculateCart([{ ...line, quantity: 8 }], [product], []).amountMinor, 9872);
});

test("corrupt reserved stock is rejected by actual cart pricing", () => {
  for (const reservedQuantity of [-1, 0.5, 11, "2"]) {
    assert.throws(() => calculateCart([line], [{ ...product, reservedQuantity }], []), error => error.statusCode === 409);
  }
});

test("digital pricing does not inherit physical availability requirements", () => {
  assert.equal(calculateCart([line], [], [{ ...product, stockQuantity: undefined }]).amountMinor, 2468);
});

test("pure pricing and availability can be loaded without database runtime imports", () => {
  assert.equal(Object.keys(require.cache).some(file => /[/\\]node_modules[/\\]mongoose[/\\]/.test(file)), false);
});
