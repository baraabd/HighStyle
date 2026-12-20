import test from "node:test";
import assert from "node:assert/strict";
import { readSellerDays, paymentMessage, readAddress, readDestination, readEstimate } from "../components/storefront/checkoutContext.ts";
import { copyFor } from "../components/gulf/presentation.ts";

const address = { street: "Al Noor", city: "Riyadh", state: "Riyadh", postalCode: "12345", country: "SA" };
const delivery = { ...address, firstName: "Buyer", lastName: "Test", phone: "+966555555555", shortAddress: "ABCD1234" };

test("only complete shipping fields can fill the legacy form", () => {
  assert.deepEqual(readAddress({ ...delivery, card: "private" }), address);
  for (const invalid of [null, [], { ...address, city: "  " }, { ...address, country: "x".repeat(201) }]) {
    assert.equal(readAddress(invalid), null);
  }
});

test("saved delivery and provider do not cross destinations or expose unrelated fields", () => {
  assert.equal(readDestination(delivery, "AE"), null);
  assert.equal(readDestination({ ...delivery, shortAddress: "" }, "SA"), null);
  assert.deepEqual(readDestination({ ...delivery, paymentMethod: "TAMARA", token: "ignored" }, "SA"),
    { ...delivery, paymentMethod: "TAMARA" });
  assert.deepEqual(readDestination({ ...delivery, paymentMethod: "other" }, "SA"), delivery);
});

test("only consistent delivery windows have a summary", () => {
  const valid = { carrier: "DHL", deliveryDaysMin: 3, deliveryDaysMax: 6 };
  assert.deepEqual(readEstimate({ ...valid, checkoutKey: "ignored" }), valid);
  for (const days of [null, 8, 0, 1.5, "1"]) assert.equal(readEstimate({ ...valid, deliveryDaysMin: days }), null);
  assert.equal(readEstimate({ ...valid, deliveryDaysMax: 95 }), null);
});

test("checkout recovery gives local actions without echoing private provider errors", () => {
  const error = (code: string) => ({ errors: [{ extensions: { code }, message: "private" }] });
  assert.match(paymentMessage(error("CONFLICT"), copyFor("en")), /orders/);
  assert.match(paymentMessage(error("RATE_LIMITED"), copyFor("ar")), /دقيقة/);
  assert.match(paymentMessage(error("UNAUTHENTICATED"), copyFor("en")), /Sign in/);
  assert.doesNotMatch(paymentMessage(error("UNKNOWN"), copyFor("ar")), /private/);
});

test("a paid order displays only a supported seller deadline", () => {
  assert.equal(readSellerDays({ sellerDays: 4 }), 4);
  for (const sellerDays of [undefined, 0, "4", NaN, 1.5, 91]) assert.equal(readSellerDays({ sellerDays }), null);
});
