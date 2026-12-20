import test from "node:test";
import assert from "node:assert/strict";
import { nearestAlternative, productFacts, unitEstimate } from "../components/storefront/productDetails.ts";

test("merchant facts prefer the current language and AR accepts only local bundled USDZ files", () => {
  const facts = productFacts([null, "material:Cotton", "material-ar:قطن", "origin:Italy", "ar-model:jacket.usdz"], "ar");
  assert.deepEqual(facts, { material: "قطن", origin: "Italy", returns: undefined, model: "/assets/models/jacket.usdz" });
  for (const value of ["../x.usdz", "https://example.test/a.usdz", "%2Fx.usdz", "a.usdz?ref=1", "model.jpg"]) {
    assert.equal(productFacts(["ar-model:" + value], "en").model, null);
  }
  assert.equal(productFacts(null, "en").returns, undefined);
});

test("product estimate multiplies a rounded unit price without guessing fees", () => {
  assert.equal(unitEstimate({ price: 0.105, discount: 50 }, 3), 0.18);
  assert.equal(unitEstimate({ price: -1, discount: 20 }, 1), null);
  assert.equal(unitEstimate({ price: 10, discount: null }, 100), null);
});

test("comparison respects category, stock and chosen variants before comparing discounted prices", () => {
  const item = {
    id: "original", __typename: "PhysicalProduct" as const, price: 50, discount: 0,
    status: "Available" as const, availableQuantity: 3, category: { id: "1", name: "Shirts" },
    sizes: ["S"], colors: ["navy"],
  };
  const options = [
    item, { ...item, id: "size", sizes: ["L"] }, { ...item, id: "colour", colors: ["blue"] },
    { ...item, id: "sold", availableQuantity: 0 }, { ...item, id: "different", category: null },
    { ...item, id: "other", price: 52 }, { ...item, id: "best", price: 98, discount: 50 },
  ];
  assert.equal(nearestAlternative(item, options, "S", "navy")?.id, "best");
  assert.equal(nearestAlternative(item, options, "XS", "navy"), null);
});
