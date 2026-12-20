import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { CI_URI } from "../../shared/demo-ci-target.js";

// Allocate one database per suite. Never clear a database provided by the caller.
export async function disposableDatabase() {
  assert.equal(process.env.MONGODB_TEST_URI, CI_URI, "Requires the isolated loopback replica set");
  const owner = randomUUID();
  const dbName = "highstyle_ci_" + owner;
  await mongoose.connect(CI_URI, { dbName, autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 10000 });
  const db = mongoose.connection.db;
  assert.ok(db);
  const leases = db.collection<{ _id: string }>("ci_lease");
  async function dispose() {
    try {
      if (mongoose.connection.readyState === 1 && await leases.findOne({ _id: owner })) {
        await db?.dropDatabase();
      }
    } finally { await mongoose.disconnect(); }
  }
  try {
    assert.equal(db.databaseName, dbName);
    const hello = await db.admin().command({ hello: 1 });
    assert.equal(hello.setName, "rs0");
    assert.equal(hello.isWritablePrimary, true);
    assert.deepEqual(hello.hosts, ["127.0.0.1:27017"]);
    assert.equal((await db.listCollections({}, { nameOnly: true }).toArray()).length, 0,
      "Refusing to modify a pre-existing database");
    await leases.insertOne({ _id: owner });
    for (const model of Object.values(mongoose.models)) {
      await model.createCollection();
      await model.createIndexes();
    }
    return dispose;
  } catch (error) {
    await dispose();
    throw error;
  }
}
