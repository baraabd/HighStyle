import assert from "node:assert/strict";
import test from "node:test";
import { ADDRESS_FIELDS, CHECKOUT_STEPS, checkoutProgress, completeDeliveryAddress, nextCheckoutStep } from "../components/storefront/checkoutFlow.mjs";

const address = { street: "1 Test St", city: "Stockholm", state: "Stockholm", postalCode: "111 22", country: "Sweden" };

test("checkout follows review, delivery, hosted payment and verified confirmation", () => {
  assert.deepEqual(CHECKOUT_STEPS, ["orderReview", "delivery", "payment", "confirmation"]);
  assert.deepEqual(ADDRESS_FIELDS, Object.keys(address));
  assert.equal(nextCheckoutStep(1, { hasItems: true }), 2);
  assert.equal(nextCheckoutStep(2, { hasItems: true, address }), 3);
  assert.equal(nextCheckoutStep(3, { hasItems: true, address }), 3);
  assert.deepEqual(checkoutProgress(3).map(s => [s.active, s.complete]), [[false, true], [false, true], [true, false], [false, false]]);
});

test("incomplete or overlong addresses never advance to hosted payment", () => {
  assert.equal(completeDeliveryAddress(address), true);
  for (const key of ADDRESS_FIELDS) {
    assert.equal(completeDeliveryAddress({ ...address, [key]: " " }), false);
    assert.equal(completeDeliveryAddress({ ...address, [key]: "a".repeat(201) }), false);
    assert.equal(nextCheckoutStep(2, { hasItems: true, address: { ...address, [key]: "" } }), 2);
  }
  assert.equal(nextCheckoutStep(1, { hasItems: false }), 1);
  assert.equal(nextCheckoutStep(2, { hasItems: true, address, blocked: true }), 2);
  assert.equal(nextCheckoutStep(0, { hasItems: true }), 0);
});
