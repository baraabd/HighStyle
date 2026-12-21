import test from "node:test";
import assert from "node:assert/strict";
import type { Order } from "../GraphQL/Queries/orderQueries";
import { claimToken, editableAddress, remainingSeconds, remainingTime } from "../components/checkout/orderWindow.ts";
import { postPurchaseText } from "../components/checkout/postPurchaseText.ts";

const captured = Date.parse("2026-09-10T12:00:00Z");
const deadline = captured + 20 * 60_000;
const order: Order = {
  id: "0123456789abcdef01234567", paymentStatus: "PAID", orderStatus: "PENDING",
  inventoryStatus: "COMMITTED", currency: "usd", finalTotal: 149, isGulf: false,
  createdAt: new Date(captured - 7200_000).toISOString(),
  editUntil: new Date(deadline).toISOString(),
};

test("the receipt follows the server deadline even when checkout started much earlier", () => {
  assert.equal(remainingTime(remainingSeconds(order, captured)), "20:00");
  assert.equal(remainingTime(remainingSeconds(order, deadline - 61_000)), "01:01");
  assert.equal(remainingTime(remainingSeconds(order, deadline - 1)), "00:01");
  assert.equal(remainingSeconds(order, deadline), 0);
  assert.equal(remainingSeconds(order, deadline + 1), 0);
});

test("ineligible orders cannot reopen receipt controls with a future timestamp", () => {
  const cases: Partial<Order>[] = [
    { editUntil: null }, { editUntil: "invalid" }, { paymentStatus: "PENDING" },
    { paymentStatus: "PARTIALLY_REFUNDED" }, { orderStatus: "CANCELED" }, { orderStatus: "SHIPPED" },
    { inventoryStatus: "RESERVED" }, { currency: "EUR" }, { isGulf: true }, { isCjSandbox: true },
    { cancellationRequestedAt: new Date(captured).toISOString() },
  ];
  for (const fields of cases) assert.equal(remainingSeconds({ ...order, ...fields }, captured), 0);
});

test("address edits only submit input fields and retain the apartment", () => {
  const address = { street: "Rue 1", city: "Paris", state: "IDF", country: "FR", postalCode: "75001", unit: "12B" };
  const response = { ...address, __typename: "Address", internalId: "private" };
  assert.deepEqual(editableAddress(response), address);
  assert.equal(editableAddress({ ...response, unit: null }).unit, "");
});

test("guest upgrade accepts only a single canonical token in a fragment", () => {
  const token = "ab12".repeat(16);
  assert.equal(claimToken("#" + token), token);
  for (const value of ["", token, "#" + token.toUpperCase(), "#" + token.slice(1), "#" + token + "a",
    "#token=" + token, "#" + token + "?next=evil", "?token=" + token]) assert.equal(claimToken(value), null);
});

test("receipt actions are localized for Arabic and Swedish with an English fallback", () => {
  assert.equal(postPurchaseText("ar").address, "تعديل العنوان");
  assert.equal(postPurchaseText("sv").cancel, "Avbryt beställningen");
  assert.equal(postPurchaseText("fr").claim, postPurchaseText("en").claim);
});
