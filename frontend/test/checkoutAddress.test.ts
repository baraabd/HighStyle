import assert from "node:assert/strict";
import test from "node:test";
import {
  addressIssues, countryCode, emptyAddress, isValidAddress, normalizeAddress, suggestPostal,
} from "../../API/shared/checkoutAddress.ts";
import { cityOptions } from "../components/checkout/addressOptions.ts";

const address = { street: "1 Main Street", city: "Riyadh", state: "Riyadh", country: "SA", postalCode: "12345" };

test("postal formatting preserves leading zeroes, unit identifiers and international formats", () => {
  for (const [country, postalCode, expected] of [
    ["السعودية", "٠١ ٢٣٤", "01234"], ["Sverige", "۴۱۱ ۰۱", "41101"], ["USA", "１２３４５６７８９", "12345-6789"],
    ["Canada", "k1a0b1", "K1A 0B1"], ["United Kingdom", "sw1a1aa", "SW1A 1AA"], ["Portugal", "1234567", "1234-567"],
  ]) {
    const raw = { ...address, country, postalCode, unit: "شقة ٠٤ - B" };
    const clean = normalizeAddress(raw);
    assert.ok(isValidAddress(raw));
    assert.equal(clean.postalCode, expected);
    assert.equal(clean.unit, "04-B");
    assert.deepEqual(normalizeAddress(clean), clean);
  }
  assert.deepEqual(normalizeAddress({ ...address, unit: null }), address);
  assert.equal(countryCode("Saudi Arabia"), "SA");
  assert.equal(countryCode("الإمارات"), "AE");
  assert.equal(countryCode("Sverige"), "SE");
  assert.equal(countryCode(""), "");
});

test("ambiguous letter substitutions need confirmation and cannot invent missing digits", () => {
  const ambiguous = { ...address, postalCode: "1O2 3I" };
  assert.equal(addressIssues(ambiguous).postalCode, "postalCode");
  assert.equal(suggestPostal(ambiguous), "10231");
  assert.equal(suggestPostal({ ...address, postalCode: "1234" }), "");
  assert.equal(suggestPostal({ ...ambiguous, country: "GB" }), "");
  for (const unit of ["#", " - ", "12!", "A//3", "apartment", "شقة رقم"]) {
    assert.equal(addressIssues({ ...address, unit }).unit, "unit");
  }
  assert.equal(isValidAddress({ ...address, street: "<tag>" }), false);
  assert.equal(isValidAddress({ ...address, country: " \n" }), false);
  assert.equal(addressIssues({ ...address, unit: "1B", street: "A".repeat(146) }, true).street, "long");
});

test("local city completion fills country and region without overwriting a unit or guessing a postcode", () => {
  const draft = { ...emptyAddress, city: "جد", unit: "5A" };
  const [option] = cityOptions(draft, "ar");
  assert.equal(option.city, "جدة");
  assert.equal(option.state, "مكة المكرمة");
  assert.equal(countryCode(option.country), "SA");
  assert.equal("postalCode" in option, false);
  assert.equal("unit" in option, false);
  assert.deepEqual(cityOptions({ ...draft, country: "Sweden" }, "ar"), []);
  assert.deepEqual(cityOptions({ ...draft, country: "Unknown" }, "ar"), []);
  assert.equal(cityOptions({ ...emptyAddress, city: "Gothen" }, "sv")[0].city, "Göteborg");
  assert.equal(cityOptions({ ...emptyAddress, city: "goteb" }, "sv")[0].state, "Västra Götaland");
});
