import { test } from "node:test";
import assert from "node:assert/strict";
import { Types } from "mongoose";
import { disposableDatabase } from "./helpers/database";
import Receipt = require("../Model/receiptOutboxModel");
import { dispatchReceipts } from "../Services/receiptOutbox";

test("expired final tracking leases fail without resending or disturbing another active worker", {
  skip: process.env.RUN_DB_TESTS !== "true" && "Requires a disposable replica set",
}, async () => {
  const dispose = await disposableDatabase();
  try {
    const task = {
      order: new Types.ObjectId(), carrier: "DHL", trackingStatus: "IN_TRANSIT", trackingNumber: "12345678",
      status: "processing" as const, attempts: 10, leaseUntil: new Date(0), claimId: "old",
    };
    await Receipt.create([
      { ...task, _id: "expired" },
      { ...task, _id: "active", claimId: "live", leaseUntil: new Date(Date.now() + 300000) },
      { ...task, _id: "retry", attempts: 9 },
    ]);
    let mails = 0;
    assert.equal(await dispatchReceipts({ sendMail: async () => { mails++; } }), 0);
    const expired = await Receipt.findById("expired").orFail();
    assert.equal(expired.status, "failed");
    assert.equal(expired.lastError, "LEASE_EXPIRED");
    assert.equal(expired.claimId, undefined);
    const active = await Receipt.findById("active").orFail();
    assert.equal(active.status, "processing");
    assert.equal(active.claimId, "live");
    const retry = await Receipt.findById("retry").orFail();
    assert.equal(retry.status, "failed");
    assert.equal(retry.attempts, 10);
    assert.equal(retry.lastError, "RECIPIENT_UNAVAILABLE");
    assert.equal(mails, 0);
  } finally {
    await dispose();
  }
});
