import test from "node:test";
import { before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { assertObjectType, type GraphQLSchema, graphql, parse, validate } from "graphql";
import { buildSchema, queryBudget } from "../app";
import policy = require("../Security/resolverPolicy");
let schema: GraphQLSchema;
before(async () => { schema = await buildSchema(); });
const id = "111111111111111111111111";
const other = "222222222222222222222222";
const customer = { userId: id, user: { _id: id }, principalType: "customer" };
const all = [policy.PUBLIC, policy.CUSTOMER, policy.STAFF, policy.ADMIN, policy.PLATFORM, policy.DISABLED];

test("every exposed root operation has exactly one explicit authorization policy", () => {
  for (const [type, root] of [["Query", schema.getQueryType()], ["Mutation", schema.getMutationType()]] as const) {
    assert.ok(root);
    for (const field of Object.keys(root.getFields())) assert.equal(all.filter(set => set.has(`${type}.${field}`)).length, 1, `${type}.${field}`);
  }
});
test("unknown future operations and public administrator registration are denied", async () => {
  for (const key of ["Mutation.futureDanger", "Mutation.register", "Mutation.createOrder", "Mutation.updateTransactionStatus", "Mutation.deleteOldPendingOrders"]) {
    await assert.rejects(policy.authorize(key, {}, customer), { statusCode: 403 });
  }
});
test("all non-public root policies reject anonymous callers before database access", async () => {
  for (const set of [policy.CUSTOMER, policy.STAFF, policy.ADMIN, policy.PLATFORM]) {
    for (const key of set) await assert.rejects(policy.authorize(key, {}, {}), { statusCode: 401 }, key);
  }
});
test("post-purchase data stays customer-only and fulfillment controls require a platform admin", async () => {
  const staff = { userId: id, principalType: "staff", user: { _id: id, role: "User", company: other } };
  for (const key of [
    "Query.orderTracking", "Mutation.rescheduleDelivery", "Query.exchangeOptions", "Mutation.requestInstantExchange",
    "Query.purchaseWallet", "Query.purchaseManual", "Query.replenishmentOptions", "Query.replenishmentPlans",
    "Mutation.reorderItem", "Mutation.subscribeItem", "Mutation.changeReplenishment",
  ]) {
    assert.ok(policy.CUSTOMER.has(key), key);
    await policy.authorize(key, {}, customer);
    await assert.rejects(policy.authorize(key, {}, staff), { statusCode: 403 }, key);
  }
  for (const key of [
    "Query.manageOrderTracking", "Mutation.setDeliveryWindows", "Mutation.recordParcelStage", "Mutation.receiveExchangeReturn",
  ]) {
    assert.ok(policy.PLATFORM.has(key), key);
    await assert.rejects(policy.authorize(key, {}, customer), { statusCode: 403 }, key);
    await assert.rejects(policy.authorize(key, {}, staff), { statusCode: 403 }, key);
  }
});
test("GraphQL aliases and fragments do not bypass customer ownership checks", async () => {
  for (const source of [`{ other:getCart(userId:"${other}"){id} }`, `query { ...Private } fragment Private on Query { GetMyOrder(customerId:"${other}"){id} }`]) {
    const result = await graphql({ schema, source, contextValue: customer });
    const cause = result.errors?.[0].originalError;
    assert.ok(cause && "statusCode" in cause);
    assert.equal(cause.statusCode, 403);
  }
});
test("password hashes and public-review email fields are absent from the schema", () => {
  assert.equal(assertObjectType(schema.getType("OutputUser")).getFields().password, undefined);
  assert.equal(assertObjectType(schema.getType("Reviewer")).getFields().email, undefined);
  assert.ok(validate(schema, parse(`{userById(userId:"${id}"){password}}`)).length);
});
test("changed frontend/admin query documents match the actual GraphQL schema", () => {
  const files = ["backend/src/GraphQL/Queries/maisonMerchantQueries.ts", "backend/src/GraphQL/Queries/userQueries.ts", "backend/src/GraphQL/Mutations/userMutations.ts", "frontend/GraphQL/Queries/reviewQueries.ts", "frontend/GraphQL/Queries/cartQueries.ts", "frontend/GraphQL/Queries/orderQueries.ts", "frontend/GraphQL/Mutations/orderMutations.ts"];
  for (const file of files) {
    const content = fs.readFileSync(path.join(__dirname, "../../..", file), "utf8");
    for (const match of content.matchAll(/gql`([\s\S]*?)`/g)) assert.deepEqual(validate(schema, parse(match[1])).map(error => error.message), [], file);
  }
});
test("query budgets include depth introduced through fragment spreads", () => {
  let source = "query { categories { categories { ...C0 } } } ";
  for (let i = 0; i < 8; i++) source += `fragment C${i} on Category { subcategories { category { ${i === 7 ? "id" : `...C${i + 1}`} } } } `;
  assert.ok(validate(schema, parse(source), [queryBudget]).some(error => error.message.includes("complexity")));
});
test("cross-company writes are refused before the underlying mutation runs", async t => {
  const Product: typeof import("../Model/physicalProductModel") = require("../Model/physicalProductModel");
  t.mock.method(Product, "findById", async () => ({ _id: id, company: other, images: [] }));
  const staff = { userId: id, principalType: "staff", user: { _id: id, role: "Admin", company: id } };
  await assert.rejects(policy.authorize("Mutation.updatePhysicalProduct", { id }, staff), { statusCode: 404 });
});
test("new merchant operations reject customer and anonymous callers", async () => {
  for (const key of ["Query.merchantPhysicalProducts", "Query.merchantProductAiEnabled", "Mutation.suggestPhysicalProduct"]) {
    await assert.rejects(policy.authorize(key, {}, {}), { statusCode: 401 });
    await assert.rejects(policy.authorize(key, {}, customer), { statusCode: 403 });
  }
});
