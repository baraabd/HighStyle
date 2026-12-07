"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const source = require("../Model/checkoutJourneyModel");
const { ensureCheckoutJourneyIndexes } = require("../Services/checkoutJourneyIndexes");

test("MongoDB enforces opted-in journey TTL and daily uniqueness even with autoIndex off",
  { skip: process.env.RUN_DB_TESTS !== "true" }, async () => {
    const uri = process.env.MONGODB_TEST_URI || "";
    const target = new URL(uri);
    if (!["127.0.0.1", "localhost"].includes(target.hostname) ||
        target.pathname !== "/highstyle_ci" ||
        target.protocol !== "mongodb:") {
      throw new Error("Refusing to modify any database except the isolated local CI database");
    }
    const isolated = uri.replace(/\/highstyle_ci(?=\?|$)/, "/highstyle_funnel_ci_" + process.pid);
    const connection = await mongoose.createConnection(isolated, {
      serverSelectionTimeoutMS: 15000, autoIndex: false
    }).asPromise();
    try {
      const Model = connection.model("CheckoutJourneyTest", source.schema, "checkoutjourneytest");
      const result = await ensureCheckoutJourneyIndexes(Model);
      assert.deepEqual(result, { ttl: true, unique: true });
      const indexes = await Model.collection.indexes();
      assert.ok(indexes.some(index => index.expireAfterSeconds === 0 && index.key.expiresAt === 1));
      assert.ok(indexes.some(index => index.unique && index.key.customer === 1 && index.key.stage === 1 && index.key.day === 1));
      assert.deepEqual(await ensureCheckoutJourneyIndexes(Model), result);
      const customer = new mongoose.Types.ObjectId();
      const record = { customer, day: "2026-12-07", stage: "CART_REVIEW" };
      await Model.create(record);
      await assert.rejects(() => Model.create(record), error => error.code === 11000);
      await Model.create({ ...record, stage: "ADDRESS_STARTED" }); // different stage is valid
      assert.equal(await Model.countDocuments({ customer }), 2);
    } finally {
      try { await connection.dropDatabase(); } finally { await connection.close(); }
    }
  });
