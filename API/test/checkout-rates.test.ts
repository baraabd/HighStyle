import { test } from "node:test";
import assert from "node:assert/strict";
import { checkoutRates } from "../Services/checkoutRates";

test("checkout only discloses current display rates without overriding USD settlement", () => {
  const asOf = "2026-03-04T00:00:00Z";
  const now = Date.parse(asOf);
  const valid = JSON.stringify({ asOf, perUsd: { USD: 6, SEK: 10.1, KWD: 0.309 } });
  assert.deepEqual(checkoutRates(valid, now), [
    { currency: "SEK", perUsd: 10.1, asOf }, { currency: "KWD", perUsd: 0.309, asOf },
  ]);
  assert.deepEqual(checkoutRates(valid, now - 1), []);
  assert.deepEqual(checkoutRates(valid, now + 72 * 3600000 + 1), []);
  for (const bad of ["null", "", "{", '{"asOf":123}', valid.replace("10.1", "-1"), valid.replace("SEK", "EURR")]) {
    assert.deepEqual(checkoutRates(bad, now), []);
  }
});
