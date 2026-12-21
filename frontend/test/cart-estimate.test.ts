import assert from "node:assert/strict";
import test from "node:test";
import { estimateCart, suggestComplement } from "../components/cart/estimate.ts";
import type { Product } from "../components/storefront/commerce.ts";

test("incentives advance on the exact merchandise cent, independent of delivery charges", () => {
  for (const [subtotal, next, remainingMinor, unlocked] of [
    [0, "shipping", 10_000, 0],
    [99.99, "shipping", 1, 0],
    [100, "gift", 10_000, 1],
    [199.99, "gift", 1, 1],
    [200, "discount", 10_000, 2],
    [299.99, "discount", 1, 2],
    [300, null, 0, 3],
    [999, null, 0, 3],
  ] as const) {
    const result = estimateCart(subtotal, "express", true);
    assert.equal(result.next?.id ?? null, next);
    assert.equal(result.remainingMinor, remainingMinor);
    assert.equal(result.milestones.filter(step => step.unlocked).length, unlocked);
    assert.equal(result.progress, Math.min(100, result.subtotalMinor / 300));
  }
});

test("delivery choices update total and ETA, preserving only the express surcharge after free shipping", () => {
  const { options } = estimateCart(20, "home", true);
  assert.deepEqual(options, [
    { method: "home", feeMinor: 800, minDays: 3, maxDays: 5 },
    { method: "pickup", feeMinor: 400, minDays: 2, maxDays: 4 },
    { method: "express", feeMinor: 1800, minDays: 1, maxDays: 2 },
  ]);
  for (const { method, feeMinor } of options) {
    assert.equal(estimateCart(20, method, true).totalMinor, 2000 + feeMinor);
    assert.equal(estimateCart(100, method, true).shippingMinor, method === "express" ? 1000 : 0);
  }
  const extra = estimateCart(300.10, "express", true);
  assert.equal(extra.discountMinor, 1500); // round the discounted amount like the catalog
  assert.equal(extra.totalMinor, 29_510);
});

test("digital-only carts skip physical perks, shipping and delivery times", () => {
  const digital = estimateCart(150, "express", false);
  assert.deepEqual(digital.options, []);
  assert.deepEqual(digital.milestones.map(step => step.id), ["discount"]);
  assert.equal(digital.totalMinor, 15_000);
  assert.equal(digital.remainingMinor, 15_000);
  assert.equal(estimateCart(300, "home", false).totalMinor, 28_500);
});

const category = { id: "women", name: "Women" };
const dress: Product = {
  id: "dress", __typename: "PhysicalProduct", price: 80, discount: null, status: "Available",
  title: "Dress", description: null, images: null, category, subcategory: { id: "dresses", name: "Dresses" },
  availableQuantity: 2, colors: ["Ivory"], sizes: ["S", "M"],
};
const cart = [{ ProductID: dress.id }];
const bag: Product = {
  ...dress, id: "bag", title: "Bag", subcategory: { id: "bags", name: "حقائب" },
  price: 25, discount: 20, sizes: [], colors: [],
};

test("only a different, available physical product that fills the gap after discounts can be suggested", () => {
  const invalid = [
    dress,
    { ...bag, price: 24.98 },
    { ...bag, cjCountryCode: "DE" },
    { ...bag, price: Number.NaN },
    { ...bag, discount: 101 },
    { ...bag, availableQuantity: 0 },
    { ...bag, status: "Unavailable" as const },
    { ...bag, __typename: "DigitalProduct" as const },
  ];
  assert.equal(suggestComplement(invalid, cart, 2000), null);
  assert.equal(suggestComplement([bag], [], 2000), null);
  assert.equal(suggestComplement([bag], cart, 0), null);
  assert.equal(suggestComplement([bag], Array.from({ length: 100 }, () => cart[0]), 2000), null);
  assert.deepEqual(suggestComplement([...invalid, bag], cart, 2000), { product: bag, priceMinor: 2000, requiresOptions: false });
});

test("one complementary item is chosen deterministically, favoring a coordinating category and the smallest overspend", () => {
  const jacket = { ...dress, id: "jacket", subcategory: { id: "jackets", name: "Jackets" }, price: 19 };
  const anotherDress = { ...dress, id: "another", price: 18 };
  const options = [dress, anotherDress, jacket, { ...bag, id: "a", colors: ["Tan"] },
    { ...bag, id: "tote", price: 50 }, { ...bag, id: "satchel" }, bag];
  for (const products of [options, [...options].reverse()]) {
    assert.equal(suggestComplement(products, cart, 1800)?.product.id, bag.id);
  }
  assert.deepEqual(suggestComplement([dress, jacket, anotherDress], cart, 1800),
    { product: jacket, priceMinor: 1900, requiresOptions: true });
  const other = { ...jacket, id: "other", category: { id: "men", name: "Men" }, price: 18 };
  assert.equal(suggestComplement([other, jacket], [{ ...cart[0], categoryId: category.id }], 1800)?.product.id, jacket.id);
});
