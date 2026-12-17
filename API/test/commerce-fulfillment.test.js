"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const { join } = require("node:path");
const vm = require("node:vm");

// Real resolver code; only database model I/O is replaced. No MongoDB acceptance.
function fixture(overrides = {}, concurrentWrite = false) {
  const path = join(__dirname, "../GraphQL/Resolver/salesResolver.js");
  const sourceRequire = createRequire(path);
  const order = {
    _id: "111111111111111111111111", orderStatus: "PENDING", paymentStatus: "PAID",
    inventoryStatus: "COMMITTED", customer: { _id: "222222222222222222222222", email: "test@example.invalid" },
    ...overrides,
  };
  const writes = [];
  const Order = {
    findById: async () => order,
    findOneAndUpdate: (filter, update, options) => {
      writes.push({ filter, update, options });
      return { populate: async () => concurrentWrite ? null : { ...order, ...update.$set } };
    },
  };
  const context = {
    module: { exports: {} },
    require: name => name === "../../Model/orderModel" ? Order :
      name === "../../Model/transactionModel" ? {} : sourceRequire(name),
  };
  vm.runInNewContext(readFileSync(path, "utf8"), context, { filename: path });
  const invoke = (orderStatus, paymentStatus = order.paymentStatus) =>
    context.module.exports.Mutation.updateOrderStatus(null, { orderId: order._id, orderStatus, paymentStatus });
  return { order, writes, invoke };
}

test("fulfillment uses a compare-and-set write without changing financial state", async () => {
  const f = fixture();
  const result = await f.invoke("SHIPPED");
  assert.equal(result.orderStatus, "SHIPPED");
  assert.equal(f.writes.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(f.writes[0])), {
    filter: { _id: f.order._id, orderStatus: "PENDING", paymentStatus: "PAID" },
    update: { $set: { orderStatus: "SHIPPED" } }, options: { new: true, runValidators: true },
  });
});

test("shipping without payment is rejected before a database write", async () => {
  const f = fixture({ paymentStatus: "PENDING", inventoryStatus: "RESERVED" });
  await assert.rejects(f.invoke("SHIPPED"), error => error.statusCode === 409);
  assert.equal(f.writes.length, 0);
});

test("a request cannot change payment state through fulfillment", async () => {
  const f = fixture();
  await assert.rejects(f.invoke("SHIPPED", "REFUNDED"), error => error.statusCode === 403);
  assert.equal(f.writes.length, 0);
});

test("paid orders and reserved stock cannot be canceled through manual status writes", async () => {
  for (const overrides of [
    { paymentStatus: "PAID" }, { paymentStatus: "PARTIALLY_REFUNDED" },
    { paymentStatus: "PENDING", inventoryStatus: "RESERVED" },
  ]) {
    const f = fixture(overrides);
    await assert.rejects(f.invoke("CANCELED"), error => error.statusCode === 409);
    assert.equal(f.writes.length, 0);
  }
});

test("same-state fulfillment requests retain the financial guard", async () => {
  const f = fixture({ orderStatus: "SHIPPED", paymentStatus: "FAILED" });
  await assert.rejects(f.invoke("SHIPPED"), error => error.statusCode === 409);
  assert.equal(f.writes.length, 0);
});

test("unknown same-state legacy records require reconciliation", async () => {
  const f = fixture({ orderStatus: "UNRECOGNIZED" });
  await assert.rejects(f.invoke("UNRECOGNIZED"), error => error.statusCode === 409);
  assert.equal(f.writes.length, 0);
});

test("terminal states cannot be rolled backwards", async () => {
  const f = fixture({ orderStatus: "COMPLETED" });
  await assert.rejects(f.invoke("PENDING"), error => error.statusCode === 409);
  assert.equal(f.writes.length, 0);
});

test("a concurrent state change is reported instead of claiming success", async () => {
  const f = fixture({}, true);
  await assert.rejects(f.invoke("SHIPPED"), error => error.statusCode === 409);
  assert.equal(f.writes.length, 1);
});
