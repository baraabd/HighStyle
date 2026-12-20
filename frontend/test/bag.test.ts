import test from "node:test";
import assert from "node:assert/strict";
import { deliveryGroups, editLine, parseDraft, preview } from "../components/cart/bag.ts";

const item = { _id: "2".repeat(24), ProductID: "3".repeat(24), price: 1.99, totalAmount: 1.99,
  quantity: 1, title: "Dress", size: "S", color: "red", image: null, fulfillmentGroup: 1 };
const cart = { id: "1".repeat(24), revision: 3, products: [item], totalAmount: 1.99, quoteKey: "quote",
  offer: { code: "TEST", discountMinor: 20 } };

test("offline edits coalesce per line and never display an unverified discount", () => {
  const draft = editLine(cart, null, item._id, 3);
  assert.deepEqual(parseDraft(JSON.stringify(draft)), draft);
  const changed = preview(cart, draft);
  assert.equal(changed?.quoteKey, null);
  assert.equal(changed?.totalAmount, 5.97);
  assert.equal(changed?.offer, null);
  assert.equal(changed?.products[0].size, "S");
  assert.equal(editLine(cart, draft, item._id, 1), null);
  assert.equal(preview(cart, editLine(cart, draft, item._id, 0))?.products.length, 0);
  assert.equal(preview({ ...cart, revision: 4 }, draft)?.totalAmount, cart.totalAmount);
});

test("invalid draft entries fail closed and delivery groups retain source order", () => {
  for (const quantity of [-1, 1.5, 100, "2", null]) {
    assert.equal(parseDraft(JSON.stringify({ cartId: cart.id, revision: 1, changes: [{ lineId: item._id, quantity }] })), null);
  }
  assert.equal(parseDraft("{"), null);
  const lines = [item, { ...item, fulfillmentGroup: 0 }, item];
  assert.deepEqual(deliveryGroups(lines, true).map(group => [group.group, group.products.length]), [[1, 2], [0, 1]]);
  assert.equal(deliveryGroups(lines, false).length, 1);
});
