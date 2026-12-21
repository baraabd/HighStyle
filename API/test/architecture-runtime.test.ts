import test from "node:test";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import mongoose from "mongoose";
import { assertEnumType, assertObjectType, validateSchema, printSchema, lexicographicSortSchema, type DocumentNode } from "graphql";
import { makeExecutableSchema } from "@graphql-tools/schema";
import { buildSchema } from "../app";
import contract = require("../Domain/commerceContracts");
import { PUBLIC_COMMERCE_ENUMS } from "../GraphQL/support/commerceEnums";
import { ownership, baseline as legacy, legacySources, schemaExtensions, resolverExtensions } from "./helpers/schema";
import { disposableDatabase } from "./helpers/database";

// Missing dependencies must fail this suite. Never substitute stubs for these checks.
test("all current Mongoose registrations retain unique owners, collections and indexes", async t => {
  const root = path.join(__dirname, "../../..");
  const files = fs.readdirSync(path.join(root, "API/Model")).filter(file => file.endsWith(".ts")).sort();
  assert.deepEqual(ownership.activeModels.map(entry => path.basename(entry.path)).sort(), files);
  const names = new Set<string>();
  const collections = new Set<string>();
  for (const entry of ownership.activeModels) {
    const model: mongoose.Model<unknown> = require(path.join(__dirname, "../Model", path.parse(entry.path).name));
    assert.equal(model.modelName, entry.model);
    assert.equal(names.has(model.modelName), false);
    assert.equal(collections.has(model.collection.name), false);
    names.add(model.modelName);
    collections.add(model.collection.name);
  }
  assert.deepEqual([...names].sort(), mongoose.modelNames().sort());
  assert.equal(names.size, 26);
  for (const [domain, owners] of Object.entries(ownership.domainOwners)) {
    assert.ok(owners.length && owners.length === new Set(owners).size, domain);
    for (const owner of owners) assert.ok(names.has(owner), domain + " has an unregistered owner " + owner);
  }
  assert.deepEqual(ownership.domainOwners.Variant, ["PhysicalProduct"]);
  assert.deepEqual(ownership.domainOwners.Payment, ["Transaction"]);
  for (const prohibited of ownership.prohibitedShadowModels) assert.equal(names.has(prohibited), false, prohibited);
  const visited = new Set<mongoose.Schema>();
  function verifyReferences(schema: mongoose.Schema, parent: string) {
    if (visited.has(schema)) return;
    visited.add(schema);
    schema.eachPath((key, path) => {
      const ref: unknown = path.options.ref ?? path.getEmbeddedSchemaType()?.options.ref;
      if (typeof ref === "string") assert.ok(names.has(ref), `Unregistered reference ${parent}.${key} → ${ref}`);
      if (path.schema) verifyReferences(path.schema, `${parent}.${key}`);
    });
  }
  for (const model of Object.values(mongoose.models)) verifyReferences(model.schema, model.modelName);
  assert.equal(mongoose.connection.readyState, 0, "Schema inspection must not open a database connection");
  if (process.env.RUN_DB_TESTS === "true") {
    t.after(await disposableDatabase());
    let indexCount = 0;
    for (const model of Object.values(mongoose.models)) {
      assert.deepEqual(await model.diffIndexes(), { toCreate: [], toDrop: [] }, model.modelName);
      indexCount += model.schema.indexes().length;
    }
    t.diagnostic(`Verified ${indexCount} declared indexes across ${names.size} models on the replica set`);
  }
});

test("Mongoose validators consume the canonical tuples without changing their values", async () => {
  for (const [name, field, values] of [
    ["Order", "paymentStatus", contract.PAYMENT_STATUSES],
    ["Order", "orderStatus", contract.ORDER_STATUSES],
    ["Order", "inventoryStatus", contract.INVENTORY_STATUSES],
    ["Transaction", "transactionStatus", contract.TRANSACTION_STATUSES],
    ["PhysicalProduct", "status", contract.PRODUCT_STATUSES],
    ["DigitalProduct", "status", contract.PRODUCT_STATUSES],
    ["DigitalProduct", "licenseType", contract.LICENSE_TYPES],
  ] as const) {
    const path = mongoose.model(name).schema.path(field);
    assert.ok(path instanceof mongoose.Schema.Types.String && "enumValues" in path);
    assert.deepEqual(path.enumValues, [...values]);
    const model = mongoose.model(name);
    await assert.rejects(new model({ [field]: "NOT_A_VALID_STATE" }).validate(),
      error => error instanceof mongoose.Error.ValidationError && Boolean(error.errors[field]),
      `${name}.${field} must still validate`);
  }
});

test("the executable GraphQL schema preserves every legacy field, input and default", async () => {
  const { default: Upload } = await import("graphql-upload/GraphQLUpload.mjs");
  const original = legacy.compositionOrder.map(file => legacySources[file]);
  const priorExtensions = schemaExtensions.map((name): DocumentNode => require(`../GraphQL/TypeDef/${name}TypeDef`));
  const previous = [...original, ...priorExtensions];
  const before = makeExecutableSchema({ typeDefs: previous, resolvers: { Upload } });
  const expected = makeExecutableSchema({
    typeDefs: [...previous, require("../GraphQL/TypeDef/guestTypeDef"), require("../GraphQL/TypeDef/checkoutTypeDef"), require("../GraphQL/TypeDef/cjTypeDef")],
    resolvers: { Upload },
  });
  const after = await buildSchema();
  assert.deepEqual(validateSchema(after), []);
  const publicSchema = printSchema(lexicographicSortSchema(after));
  assert.equal(publicSchema, printSchema(lexicographicSortSchema(expected)));
  // Independently pin the entire pre-checkout schema, including the account extensions.
  assert.equal(createHash("sha256").update(printSchema(lexicographicSortSchema(before))).digest("hex"),
    "3b3c87eba1c0e6019511c2c3fb1e9867b115165ce0047ebca4f0477168995f45",
    "Review public schema changes against the deployed client contract before updating this fingerprint");
  for (const [name, values] of Object.entries(PUBLIC_COMMERCE_ENUMS)) {
    assert.deepEqual(assertEnumType(after.getType(name)).getValues().map(value => value.name), [...values]);
  }
  assert.equal(String(assertObjectType(after.getType("Order")).getFields().inventoryStatus.type), "String");
});

test("resolver assembly retains every existing operation and field resolver", () => {
  const baseline: Record<string, string[]> = require("../../test/fixtures/resolver-contract-v1.json");
  const resolvers: Record<string, object> = require("../GraphQL/Resolver");
  const actual = Object.fromEntries(Object.keys(resolvers).sort().map(type => [type, Object.keys(resolvers[type]).sort()]));
  const expected = structuredClone(baseline);
  expected.Query.push("discoverCatalog");
  expected.Query.sort();
  for (const name of [...resolverExtensions, "cj"]) {
    const extension: Record<string, unknown> = require(`../GraphQL/Resolver/${name}Resolver`);
    for (const [type, fields] of Object.entries(extension)) {
      assert.ok(fields && typeof fields === "object");
      expected[type] = [...(expected[type] || []), ...Object.keys(fields)].sort();
    }
  }
  const additions = {
    Cart: ["savedProducts"],
    Order: ["isCjSandbox", "cjReturnUntil", "editUntil", "parentOrder", "cancellationRequestedAt"],
    Query: ["walletBalanceMinor", "checkoutRates"],
    Mutation: ["saveCartItem", "restoreCartItem", "deleteSavedItem",
      "beginGuestCheckout", "requestGuestUpgrade", "claimGuestOrder",
      "startCartCheckout", "editOrderAddress", "cancelPaidOrder", "addOrderItem"],
  };
  for (const [type, fields] of Object.entries(additions)) {
    expected[type] = [...(expected[type] || []), ...fields].sort();
  }
  assert.deepEqual(actual, expected);
});
