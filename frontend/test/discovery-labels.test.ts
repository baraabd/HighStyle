import test from "node:test";
import assert from "node:assert/strict";
import { filterChips, removeChip, explain } from "../components/storefront/discovery/filterLabels.ts";
import type { CatalogHit } from "../GraphQL/Queries/discoveryQueries.ts";

test("removing one parsed option keeps other values and removing an upper price also removes strictness", () => {
  const criteria = { terms: ["shoes"], colors: ["black", "red"], maxPrice: 120, below: true, deliveryDays: 0 };
  const labels = filterChips(criteria, "ar");
  const color = labels.find(chip => chip.value === "red");
  const price = labels.find(chip => chip.field === "maxPrice");
  assert.ok(color && price);
  assert.deepEqual(removeChip(criteria, color), { ...criteria, colors: ["black"] });
  assert.deepEqual(removeChip(criteria, price), { terms: ["shoes"], colors: ["black", "red"], deliveryDays: 0 });
  assert.equal(labels.find(chip => chip.field === "deliveryDays")?.label, "اليوم");
  assert.deepEqual(criteria.colors, ["black", "red"]);
});

test("unknown delivery, a one-day delay and alternative colours have separate shopper explanations", () => {
  const hit: CatalogHit = {
    product: { __typename: "PhysicalProduct", title: "Shoes", id: "shoe", price: 99, status: "Available",
      discount: null, description: null, category: null, images: null, colors: ["White"] },
    relaxed: ["deliveryDays", "colors"], missingTerms: ["runner"], repurchaseRate: null,
  };
  assert.deepEqual(explain(hit, { deliveryDays: 1 }, "ar"), ["لم يطابق runner", "موعد التوصيل غير محدد", "لون بديل White"]);
  hit.product.deliveryDays = 2;
  assert.equal(explain(hit, { deliveryDays: 1 }, "ar")[1], "التوصيل بعد الموعد بيوم");
  assert.equal(explain(hit, { deliveryDays: 1 }, "en")[1], "Delivery one day later");
});
