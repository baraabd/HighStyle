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
}, 60000);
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
}, 60000);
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
}, 60000);
import feeds from "../src/features/13.ts";
import {
  buildOrderDispatchBatches,
  settle,
  shipment,
} from "../src/features/14.ts";
it("groups in input order with stable dispatch keys", () => {
  const batches = buildOrderDispatchBatches("ORD-900", [
    { sku: "RING-01", supplierCode: "BIGBUY_ES", quantity: 1 },
    { sku: "NFC-02", supplierCode: "SYNCEE_DE", quantity: 2 },
    { sku: "NECK-03", supplierCode: "BIGBUY_ES", quantity: 1 },
  ]);
  expect(batches).toHaveLength(2);
  expect(batches[0]).toMatchObject({
    idempotencyKey: "dispatch:ORD-900:BIGBUY_ES",
    items: [
      { sku: "RING-01", quantity: 1 },
      { sku: "NECK-03", quantity: 1 },
    ],
  });
});
it("rolls back a partial reservation and dispatches once on replay", async () => {
  const db = await connect();
  try {
    const supply = feeds.example.feed[0];
    await feeds.run({ ...feeds.example, approve: ["BB1"] }, db);
    await db.query(
      "INSERT INTO checkout_orders VALUES ('O1','pi_1','demo',5000,'EUR','ES',$1,false)",
      [
        JSON.stringify([
          { sku: "R1", quantity: 2 },
          { sku: "R2", quantity: 1 },
        ]),
      ],
    );
    const event = {
      id: "pi_1",
      amount_received: 5000,
      currency: "eur",
      status: "succeeded",
      livemode: false,
    };
    await expect(settle(db, event)).rejects.toThrow("Insufficient");
    expect(
      (await db.query("SELECT available FROM supplier_products")).rows,
    ).toEqual([{ available: 12 }]);
    await feeds.run(
      {
        feed: [{ ...supply, supplierSku: "BB2", sku: "R2" }],
        approve: ["BB2"],
      },
      db,
    );
    await Promise.all([settle(db, event), settle(db, event)]);
    expect(
      (await db.query("SELECT available FROM supplier_products ORDER BY sku"))
        .rows,
    ).toEqual([{ available: 10 }, { available: 11 }]);
    const tracking = {
      orderId: "O1",
      supplierCode: "bigbuy_ES",
      tracking_number: "ABC",
    };
    await shipment(db, { ...tracking, deliveredAtIso: "2026-01-01T10:00:00Z" });
    await shipment(db, tracking);
    expect((await db.query("SELECT status FROM fulfillments")).rows).toEqual([
      { status: "delivered" },
    ]);
  } finally {
    await db.close();
  }
}, 60000);
import checkout, {
  resolveEuPaymentMethods as methods,
  prepareCheckout,
} from "../src/features/18.ts";
import pricing from "../src/features/08.ts";
it("limits payment options by configured market", () => {
  expect(methods("se", "SEK").enabledMethods).toContain("klarna");
  expect(methods("ES", "EUR").enabledMethods).toEqual([
    "card",
    "apple_pay",
    "google_pay",
  ]);
  expect(() => methods("ES", "SEK")).toThrow();
  expect(() => methods("US", "EUR")).toThrow();
});
it("uses approved prices and persists only matching test intents", async () => {
  const db = await connect();
  try {
    await feeds.run({ ...feeds.example, approve: ["BB1"] }, db);
    await pricing.run([{ ...pricing.example[0], approve: true }], db);
    const config = {
      ES: { vatBasisPoints: 2000, shippingMinor: 500, minorPerEuro: 100 },
    };
    const input = { ...checkout.example, action: "createTestIntent" };
    await expect(
      prepareCheckout(db, input, config, "sk_live_invalid"),
    ).rejects.toThrow();
    const result = await prepareCheckout(
      db,
      input,
      config,
      "sk_test_local",
      async (_url, init) => {
        expect(String(init?.body)).toContain("amount=6000");
        return Response.json({
          id: "pi_test",
          livemode: false,
          amount: 6000,
          currency: "eur",
        });
      },
    );
    expect(result).toMatchObject({ vatMinor: 1000, amount: 6000 });
    await expect(
      settle(db, {
        id: "pi_test",
        amount_received: 5999,
        currency: "eur",
        status: "succeeded",
        livemode: false,
      }),
    ).rejects.toThrow();
  } finally {
    await db.close();
  }
}, 60000);
