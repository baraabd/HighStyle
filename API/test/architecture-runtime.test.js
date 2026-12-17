"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const mongoose = require("mongoose");
const { validateSchema, printSchema, lexicographicSortSchema } = require("graphql");
const { makeExecutableSchema } = require("@graphql-tools/schema");
const { buildSchema } = require("../app");
const contract = require("../Domain/commerceContracts");
const { PUBLIC_COMMERCE_ENUMS } = require("../GraphQL/support/commerceEnums");
const ownership = require("../../docs/commerce/entity-ownership.json");
const legacy = require("./fixtures/s01-legacy-type-definitions.json");

// Missing dependencies must fail this suite. Never substitute stubs for these checks.
test("all current Mongoose registrations retain unique owners and collections", () => {
  const root = path.join(__dirname, "../..");
  const files = fs.readdirSync(path.join(root, "API/Model")).filter(file => file.endsWith(".js")).sort();
  assert.deepEqual(ownership.activeModels.map(entry => path.basename(entry.path)).sort(), files);
  const names = new Set();
  const collections = new Set();
  for (const entry of ownership.activeModels) {
    const model = require(path.join(root, entry.path));
    assert.equal(model.modelName, entry.model);
    assert.equal(names.has(model.modelName), false);
    assert.equal(collections.has(model.collection.name), false);
    names.add(model.modelName);
    collections.add(model.collection.name);
  }
  assert.deepEqual([...names].sort(), mongoose.modelNames().sort());
  assert.equal(names.size, 25);
  assert.equal(mongoose.connection.readyState, 0, "Schema inspection must not open a database connection");
});

test("Mongoose validators consume the canonical tuples without changing their values", () => {
  for (const [name, field, values] of [
    ["Order", "paymentStatus", contract.PAYMENT_STATUSES],
    ["Order", "orderStatus", contract.ORDER_STATUSES],
    ["Order", "inventoryStatus", contract.INVENTORY_STATUSES],
    ["Transaction", "transactionStatus", contract.TRANSACTION_STATUSES],
    ["PhysicalProduct", "status", contract.PRODUCT_STATUSES],
    ["DigitalProduct", "status", contract.PRODUCT_STATUSES],
    ["DigitalProduct", "licenseType", contract.LICENSE_TYPES],
  ]) {
    assert.deepEqual(mongoose.model(name).schema.path(field).enumValues, [...values]);
    const model = mongoose.model(name);
    const invalid = new model({ [field]: "NOT_A_VALID_STATE" }).validateSync();
    assert.ok(invalid?.errors[field], `${name}.${field} must still validate`);
  }
});

test("the executable GraphQL schema preserves every legacy field, input and default", async () => {
  const { default: Upload } = await import("graphql-upload/GraphQLUpload.mjs");
  const original = legacy.compositionOrder.map(file => require(`./fixtures/s01-legacy/${file}`));
  const before = makeExecutableSchema({
    typeDefs: [...original, require("../GraphQL/TypeDef/gulfTypeDef")], resolvers: { Upload },
  });
  const after = await buildSchema();
  assert.deepEqual(validateSchema(after), []);
  assert.equal(printSchema(lexicographicSortSchema(after)), printSchema(lexicographicSortSchema(before)));
  for (const [name, values] of Object.entries(PUBLIC_COMMERCE_ENUMS)) {
    assert.deepEqual(after.getType(name).getValues().map(value => value.name), [...values]);
  }
  assert.equal(String(after.getType("Order").getFields().inventoryStatus.type), "String");
});

test("resolver assembly retains every existing operation and field resolver", () => {
  const baseline = require("./fixtures/resolver-contract-v1.json");
  const resolvers = require("../GraphQL/Resolver");
  const actual = Object.fromEntries(Object.keys(resolvers).sort().map(type => [type, Object.keys(resolvers[type]).sort()]));
  const expected = structuredClone(baseline);
  for (const [type, fields] of Object.entries(require("../GraphQL/Resolver/gulfResolver"))) {
    expected[type] = [...(expected[type] || []), ...Object.keys(fields)].sort();
  }
  assert.deepEqual(actual, expected);
});
