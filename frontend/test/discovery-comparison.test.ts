import assert from "node:assert/strict";
import test from "node:test";
import type { Product } from "../components/storefront/commerce.ts";
import { COMPARISON_LIMIT, differences } from "../components/storefront/discovery/comparison.ts";

const shoe: Product = {
  id: "1", __typename: "PhysicalProduct", title: "Trail", price: 100, discount: 10, status: "Available",
  description: null, category: null, images: null, sizes: ["S", "M"], colors: ["Ink", "Olive"], availableQuantity: 3,
};

test("a single selection is pending, equal effective prices and reordered options produce no rows", () => {
  const alternative = {
    ...shoe, id: "2", title: "City", price: 90, discount: 0, availableQuantity: 5,
    colors: [" olive", "INK", "ink "], sizes: ["M", "S"],
  };
  assert.deepEqual(differences([shoe], "physical", "en"), []);
  assert.deepEqual(differences([shoe, alternative], "physical", "en"), []);
});

test("one differing fourth product creates only the material rows, preserving selection order", () => {
  assert.equal(COMPARISON_LIMIT, 4);
  const items = Array.from({ length: 4 }, (_, i) => ({ ...shoe, id: String(i) }));
  items[3] = { ...items[3], price: 120, sizes: ["XL"], availableQuantity: 0 };
  const rows = differences(items, "physical", "en");
  assert.deepEqual(rows.map(row => row.label), ["Price", "Availability", "Sizes"]);
  assert.match(rows[0].values[3], /USD.*108\.00/);
  assert.deepEqual(rows[1].values, ["In stock", "In stock", "In stock", "Sold out"]);
  assert.equal(rows[2].values[3], "XL");
});

test("unreported delivery, rain resistance and repurchases remain distinct from zero or false in Arabic", () => {
  const rows = differences([shoe, { ...shoe, id: "2", rainproof: false, deliveryDays: 0, repurchaseRate: 0 }], "physical", "ar");
  assert.deepEqual(rows.map(row => row.label), ["التوصيل المتوقع", "مقاومة المطر", "إعادة الشراء"]);
  assert.deepEqual(rows[0].values, ["—", "اليوم"]);
  assert.deepEqual(rows[1].values, ["—", "لا"]);
  assert.match(rows[2].values[1], /[٠0]/);
});

test("digital products compare file characteristics independently of physical attributes", () => {
  const file: Product = { ...shoe, __typename: "DigitalProduct", fileFormat: "PDF", compatibility: ["macOS", "Windows"] };
  const other = { ...file, id: "2", fileFormat: "EPUB", colors: null, compatibility: ["Windows", "macOS"] };
  assert.deepEqual(differences([file, other], "digital", "en"), [{ label: "Format", values: ["PDF", "EPUB"] }]);
});

test("comparison only shows known warehouse locations and never infers transit time", () => {
  const products = [shoe, { ...shoe, id: "2", cjCountryCode: "ES" }, { ...shoe, id: "3", cjCountryCode: "PL" }];
  assert.deepEqual(differences(products, "physical", "en"), [{ label: "Dispatch country", values: ["—", "Spain", "Poland"] }]);
});
