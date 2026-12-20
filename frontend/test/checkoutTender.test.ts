import test from "node:test";
import assert from "node:assert/strict";
import { creditInCents, destinationCurrency, maximumCredit } from "../components/checkout/tender.ts";

test("split tender protects the card minimum and rejects excessive credit after cart changes", () => {
  assert.equal(maximumCredit(1000, 1000), 950);
  assert.equal(maximumCredit(49, 100), 0);
  assert.equal(maximumCredit(1200, 260), 260);
  assert.equal(maximumCredit(100.1, 200), 0);
  assert.equal(creditInCents("٩٫٥٠", 950), 950);
  assert.equal(creditInCents("1,2", 150), 120);
  assert.equal(creditInCents("1.15", 150), 115);
  assert.equal(creditInCents("", 0), 0);
  for (const raw of ["9.51", "1.235", "-1", "1e2", "NaN", "1,20.00", " "]) {
    assert.equal(creditInCents(raw, 950), null);
  }
});

test("delivery destination takes precedence over UI language for indicative conversion", () => {
  assert.equal(destinationCurrency("السعودية", "sv"), "SAR");
  assert.equal(destinationCurrency("Kuwait", "ar"), "KWD");
  assert.equal(destinationCurrency("Sverige", "ar"), "SEK");
  assert.equal(destinationCurrency("United States", "sv"), "USD");
  assert.equal(destinationCurrency("", "sv"), "SEK");
  assert.equal(destinationCurrency("?", "sv"), "USD");
});
