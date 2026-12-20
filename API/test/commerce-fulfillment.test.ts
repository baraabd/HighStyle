import test from "node:test";
import assert from "node:assert/strict";
import { loadFixture } from "./helpers/modules";

// Real resolver code; only database model I/O is replaced. No MongoDB acceptance.
function fixture(overrides = {}, concurrentWrite = false) {
  const order = {
    _id: "111111111111111111111111", orderStatus: "PENDING", paymentStatus: "PAID",
    inventoryStatus: "COMMITTED", customer: { _id: "222222222222222222222222", email: "test@example.invalid" },
    ...overrides,
  };
  const writes: { filter: object; update: object; options: object }[] = [];
  const Order = {
    findById: async () => order,
    findOneAndUpdate: (filter: object, update: { $set: object }, options: object) => {
      writes.push({ filter, update, options });
      return { populate: async () => concurrentWrite ? null : { ...order, ...update.$set } };
    },
  };
  type Sales = { Mutation: { updateOrderStatus(parent: null, input: { orderId: string; orderStatus: string; paymentStatus: string }): Promise<{ orderStatus: string }> } };
  const sales = loadFixture<Sales>(require.resolve("../GraphQL/Resolver/salesResolver"), {
    "../../Model/orderModel": Order,
    "../../Model/transactionModel": {},
  });
  const invoke = (orderStatus: string, paymentStatus = order.paymentStatus) =>
    sales.Mutation.updateOrderStatus(null, { orderId: order._id, orderStatus, paymentStatus });
  return { order, writes, invoke };
}

test("fulfillment uses a compare-and-set write without changing financial state", async () => {
  const f = fixture();
  const result = await f.invoke("SHIPPED");
  assert.equal(result.orderStatus, "SHIPPED");
  assert.equal(f.writes.length, 1);
  const write = JSON.parse(JSON.stringify(f.writes[0]));
  const shippedAt = write.update.$set.shippedAt;
  assert.equal(new Date(shippedAt).toISOString(), shippedAt);
  assert.deepEqual(write, {
    filter: { _id: f.order._id, orderStatus: "PENDING", paymentStatus: "PAID" },
    update: { $set: { orderStatus: "SHIPPED", shippedAt } }, options: { returnDocument: "after", runValidators: true },
  });
});

test("shipping without payment is rejected before a database write", async () => {
  const f = fixture({ paymentStatus: "PENDING", inventoryStatus: "RESERVED" });
  await assert.rejects(f.invoke("SHIPPED"), { statusCode: 409 });
  assert.equal(f.writes.length, 0);
});

test("a request cannot change payment state through fulfillment", async () => {
  const f = fixture();
  await assert.rejects(f.invoke("SHIPPED", "REFUNDED"), { statusCode: 403 });
  assert.equal(f.writes.length, 0);
});

test("paid orders and reserved stock cannot be canceled through manual status writes", async () => {
  for (const overrides of [
    { paymentStatus: "PAID" }, { paymentStatus: "PARTIALLY_REFUNDED" },
    { paymentStatus: "PENDING", inventoryStatus: "RESERVED" },
  ]) {
    const f = fixture(overrides);
    await assert.rejects(f.invoke("CANCELED"), { statusCode: 409 });
    assert.equal(f.writes.length, 0);
  }
});

test("same-state fulfillment requests retain the financial guard", async () => {
  const f = fixture({ orderStatus: "SHIPPED", paymentStatus: "FAILED" });
  await assert.rejects(f.invoke("SHIPPED"), { statusCode: 409 });
  assert.equal(f.writes.length, 0);
});

test("unknown same-state legacy records require reconciliation", async () => {
  const f = fixture({ orderStatus: "UNRECOGNIZED" });
  await assert.rejects(f.invoke("UNRECOGNIZED"), { statusCode: 409 });
  assert.equal(f.writes.length, 0);
});

test("terminal states cannot be rolled backwards", async () => {
  const f = fixture({ orderStatus: "COMPLETED" });
  await assert.rejects(f.invoke("PENDING"), { statusCode: 409 });
  assert.equal(f.writes.length, 0);
});

test("a concurrent state change is reported instead of claiming success", async () => {
  const f = fixture({}, true);
  await assert.rejects(f.invoke("SHIPPED"), { statusCode: 409 });
  assert.equal(f.writes.length, 1);
});


test("replaying a delivery does not reset the original returns deadline", async () => {
  const f = fixture({ orderStatus: "DELIVERED", deliveredAt: new Date(0) });
  await f.invoke("DELIVERED");
  assert.deepEqual(JSON.parse(JSON.stringify(f.writes[0].update)), { $set: { orderStatus: "DELIVERED" } });
});
