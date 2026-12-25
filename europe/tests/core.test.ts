import { it, expect } from "vitest";
import { connect } from "../src/core.ts";
import archive from "../src/features/01.ts";
it("archives valid records once and isolates malformed rows", async () => {
  const db = await connect();
  try {
    const record = {
      source: "minea",
      externalId: "a",
      platform: "meta",
      euMarketCode: "se",
      adLifespanDays: 2,
      hookText: "A gift",
      creativeUrl: "https://example.org/",
      estimatedSpendEur: 9,
      capturedAtIso: "2026-01-01T00:00:00Z",
    };
    expect(
      (
        await archive.run(
          [record, record, { ...record, creativeUrl: "javascript:void(0)" }],
          db,
        )
      )[0],
    ).toEqual({ inserted: 1, rejected: 1 });
  } finally {
    await db.close();
  }
}, 30000);
import { createHmac } from "node:crypto";
import { receive, processNext } from "../src/queue.ts";
it("rejects stale signatures and claims concurrent deliveries once", async () => {
  const db = await connect();
  try {
    const body = JSON.stringify({
      id: "evt_1",
      type: "payment_intent.succeeded",
      data: {},
    });
    const sig =
      "t=100,v1=" +
      createHmac("sha256", "test")
        .update("100." + body)
        .digest("hex");
    const run = () => receive(db, "stripe", body, sig, "test", 100000);
    await expect(
      receive(db, "stripe", body, sig, "test", 500000),
    ).rejects.toThrow();
    expect(await Promise.all([run(), run()])).toEqual(["queued", "duplicate"]);
    await processNext(db, "stripe", async () => {
      throw Error("private");
    });
    expect((await db.query("SELECT status,last_error FROM jobs")).rows).toEqual(
      [{ status: "failed", last_error: "Handler failed" }],
    );
  } finally {
    await db.close();
  }
}, 30000);
import {
  issueProfile,
  updateNfcDestination,
  validateEngravingText,
} from "../src/features/06.ts";
it("protects owner updates, link schemes and irreversible locks", async () => {
  expect(() =>
    validateEngravingText({
      text: "<img>",
      fontStyle: "serif",
      position: "inner",
    }),
  ).toThrow();
  const db = await connect();
  try {
    const input = {
      ...(await issueProfile(db)),
      lock: true,
      gift: { kind: "link", value: "https://example.org" },
    };
    await expect(
      updateNfcDestination(db, {
        ...input,
        gift: { kind: "link", value: "javascript:alert(1)" },
      }),
    ).rejects.toThrow();
    await expect(
      updateNfcDestination(db, { ...input, ownerKey: "a".repeat(43) }),
    ).rejects.toThrow();
    await updateNfcDestination(db, input);
    await expect(updateNfcDestination(db, input)).rejects.toThrow();
  } finally {
    await db.close();
  }
}, 30000);
