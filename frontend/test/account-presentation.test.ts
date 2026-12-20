import test from "node:test";
import assert from "node:assert/strict";
import { accountPath, changedVariant, localRange, localTime, sectionOf, variant, warrantyState } from "../components/account/presentation.ts";

test("order services keep the selected order in navigation and reject unknown tabs", () => {
  assert.equal(sectionOf("wallet"), "wallet");
  assert.equal(sectionOf(["exchange"]), "tracking");
  assert.equal(sectionOf("constructor"), "tracking");
  assert.equal(accountPath("subscriptions", "a&b"), "/page/account/orders?section=subscriptions&order=a%26b");
});

test("delivery windows cross midnight in the shopper's local time", () => {
  const start = new Date(2026, 9, 20, 23);
  const end = new Date(2026, 9, 21, 2);
  const range = localRange({ start: start.toISOString(), end: end.toISOString() }, "en-GB");
  assert.match(range, /20.*23:00.*21.*02:00/);
  assert.equal(localTime("bad date", "ar"), "—");
});

test("an exchange requires an actual change and preserves unconfigured dimensions", () => {
  const line = { size: null, color: "Sage" };
  assert.equal(variant(line), "Sage");
  assert.equal(changedVariant(line, "", "Sage"), false);
  assert.equal(changedVariant(line, "", "Ink"), true);
  assert.equal(changedVariant({ size: "S", color: "Sage" }, "M", "Sage"), true);
});

test("unrecorded, awaiting delivery, active and expired warranty states are distinct", () => {
  const now = Date.parse("2026-10-15T13:00:00Z");
  assert.equal(warrantyState(null, null, now), "noWarranty");
  assert.equal(warrantyState(null, 12, now), "pendingWarranty");
  assert.equal(warrantyState("2026-10-15T13:00:01Z", 12, now), "coveredUntil");
  assert.equal(warrantyState("2026-10-15T13:00:00Z", 12, now), "expiredOn");
});
