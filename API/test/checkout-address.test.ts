import assert from "node:assert/strict";
import test from "node:test";
import { shippingAddress } from "../Services/checkout";

test("direct checkout validates postal and unit input without trusting browser corrections", () => {
  const raw = {
    street: " Main Street ", city: "Riyadh", state: "Riyadh", country: "SA",
    postalCode: "١٢ ٣٤٥", unit: "شقة ٠٤",
  };
  assert.deepEqual(shippingAddress(raw), { ...raw, street: "Main Street", postalCode: "12345", unit: "04" });
  for (const edit of [{ postalCode: "1O345" }, { postalCode: "1234" }, { unit: "#" }, { unit: "12\n3" },
    { street: " " }, { unit: "1".repeat(25) }]) {
    assert.throws(() => shippingAddress({ ...raw, ...edit }), { statusCode: 400 });
  }
});
