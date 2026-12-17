"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, readdirSync } = require("node:fs");
const { join } = require("node:path");
const contracts = require("../Domain/commerceContracts");
const root = join(__dirname, "../..");

const expectedEdges = new Set(["PENDING:SHIPPED", "PENDING:CANCELED", "SHIPPED:DELIVERED", "DELIVERED:COMPLETED"]);
for (const from of contracts.ORDER_STATUSES) {
  for (const to of contracts.ORDER_STATUSES) {
    test(`fulfillment contract ${from} -> ${to}`, () => {
      assert.equal(contracts.canTransitionOrder(from, to), from === to || expectedEdges.has(`${from}:${to}`));
    });
  }
}

test("untrusted or inherited status names fail closed, including same-state requests", () => {
  for (const value of ["__proto__", "constructor", "toString", "", "paid", null, undefined, {}, 1, ["PENDING"]]) {
    assert.equal(contracts.canTransitionOrder(value, value), false);
    assert.equal(contracts.canTransitionOrder("PENDING", value), false);
    assert.equal(contracts.canTransitionOrder(value, "SHIPPED"), false);
  }
});

test("shared contract lists and every transition are immutable", () => {
  for (const value of [contracts.PRODUCT_TYPES, contracts.INVENTORY_STATUSES, contracts.PAYMENT_STATUSES,
    contracts.TRANSACTION_STATUSES, contracts.ORDER_STATUSES, contracts.ORDER_TRANSITIONS,
    ...Object.values(contracts.ORDER_TRANSITIONS)]) assert.ok(Object.isFrozen(value));
  assert.throws(() => contracts.ORDER_TRANSITIONS.PENDING.push("COMPLETED"), TypeError);
});

test("persisted contract values remain backward compatible", () => {
  assert.deepEqual(contracts.PRODUCT_TYPES, ["PHYSICAL", "DIGITAL"]);
  assert.deepEqual(contracts.INVENTORY_STATUSES, ["UNRESERVED", "RESERVED", "COMMITTED", "RELEASED"]);
  assert.deepEqual(contracts.PAYMENT_STATUSES, ["PENDING", "PAID", "FAILED", "CASH_ON_DELIVERY", "PARTIALLY_REFUNDED", "REFUNDED"]);
  assert.deepEqual(contracts.TRANSACTION_STATUSES, ["PENDING", "SUCCESSFUL", "FAILED", "PARTIALLY_REFUNDED", "REFUNDED"]);
});

test("the active Mongoose registration inventory matches reviewed ownership", () => {
  const inventory = JSON.parse(readFileSync(join(root, "docs/commerce/entity-ownership.json"), "utf8"));
  const actual = [];
  for (const file of readdirSync(join(root, "API/Model")).filter(name => name.endsWith(".js")).sort()) {
    const source = readFileSync(join(root, "API/Model", file), "utf8");
    for (const match of source.matchAll(/mongoose\.model\(\s*["']([^"']+)["']/g)) {
      actual.push({ model: match[1], path: `API/Model/${file}` });
    }
  }
  assert.deepEqual(actual, inventory.activeModels);
  const names = actual.map(item => item.model);
  assert.equal(new Set(names).size, names.length, "one owner per registered model");
  assert.deepEqual(inventory.domainOwners.Payment, ["Transaction"]);
  for (const name of inventory.prohibitedShadowModels) assert.ok(!names.includes(name), name);
  for (const owners of Object.values(inventory.domainOwners)) {
    for (const owner of owners) assert.ok(names.includes(owner), owner);
  }
});

test("the active GraphQL composition does not import the legacy schema tree", () => {
  for (const path of ["API/app.js", "API/GraphQL/TypeDef/index.js", "API/GraphQL/Resolver/index.js"]) {
    const source = readFileSync(join(root, path), "utf8");
    assert.doesNotMatch(source, /(?:require\s*\(\s*|from\s*)["'][^"']*\bsrc\//);
  }
});

test("models and fulfillment resolver consume the canonical contract", () => {
  const order = readFileSync(join(root, "API/Model/orderModel.js"), "utf8");
  const transaction = readFileSync(join(root, "API/Model/transactionModel.js"), "utf8");
  const sales = readFileSync(join(root, "API/GraphQL/Resolver/salesResolver.js"), "utf8");
  for (const name of ["PRODUCT_TYPES", "INVENTORY_STATUSES", "PAYMENT_STATUSES", "ORDER_STATUSES"]) {
    assert.ok(order.includes(`enum: [...${name}]`));
  }
  assert.ok(transaction.includes("enum: [...TRANSACTION_STATUSES]"));
  assert.ok(sales.includes("!canTransitionOrder(order.orderStatus, orderStatus)"));
  for (const guard of ["Payment status cannot be changed manually", "Payment is required before shipment",
    "Reconcile/refund the payment before cancellation", "Cancel the Stripe checkout through the reservation workflow"]) {
    assert.ok(sales.includes(guard), guard);
  }
});
