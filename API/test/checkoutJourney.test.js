"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { authorize, CUSTOMER, PLATFORM } = require("../Security/resolverPolicy");
const { STAGES, DATA_RETENTION_DAYS, lookbackDays, summarizeJourney } = require("../GraphQL/Resolver/checkoutJourneyResolver");

const id = "a".repeat(24);
const customer = { userId: id, user: { _id: id }, principalType: "customer" };

test("funnel uses only allowlisted stages and has bounded retention", () => {
  assert.deepEqual(STAGES, ["PRODUCT_VIEW", "CART_REVIEW", "ADDRESS_STARTED", "ADDRESS_READY", "PAYMENT_REVIEW"]);
  assert.equal(DATA_RETENTION_DAYS, 90);
  assert.equal(lookbackDays(30), 30);
  for (const days of [0, -1, 91, 1.5, "30", null]) assert.throws(() => lookbackDays(days));
});

test("funnel summary returns only counts, never personal records", () => {
  const summary = summarizeJourney([{ _id: "CART_REVIEW", customers: 4 }, { _id: "PAYMENT_REVIEW", customers: 2 }, { _id: "NOT_APPROVED", customers: 900 }], 1, 30);
  assert.equal(summary.steps.length, 5);
  assert.equal(summary.steps.find(s => s.stage === "CART_REVIEW").customers, 4);
  assert.equal(summary.steps.find(s => s.stage === "PRODUCT_VIEW").customers, 0);
  assert.equal(summary.paidOrders, 1);
  assert.doesNotMatch(JSON.stringify(summary), /email|customerId|sessionId|ipAddress/i);
});

test("the public may not write checkout metrics or read platform-wide analytics", async () => {
  assert.ok(CUSTOMER.has("Mutation.recordCheckoutStep"));
  assert.ok(CUSTOMER.has("Mutation.updateCheckoutPreferences"));
  assert.ok(PLATFORM.has("Query.checkoutFunnel"));
  await assert.rejects(() => authorize("Mutation.recordCheckoutStep", { stage: "CART_REVIEW" }), /Authentication required/);
  await assert.rejects(() => authorize("Query.checkoutFunnel", { days: 30 }, customer), /Staff access required/);
  await assert.doesNotReject(() => authorize("Mutation.recordCheckoutStep", { stage: "CART_REVIEW" }, customer));
});
