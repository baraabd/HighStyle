import nfc from "../src/features/06.ts";
import gallery from "../src/features/20.ts";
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
    const piece = { action: "issue", orderId: "O1", sku: "R1", unit: 1 };
    await expect(nfc.run({ ...piece, unit: 3 }, db)).rejects.toThrow();
    expect(await nfc.run(piece, db)).toHaveProperty("ownerKey");
    await expect(nfc.run(piece, db)).rejects.toThrow("Already issued");
    const review = {
      action: "publish",
      orderId: "O1",
      sku: "R1",
      material: "925",
      size: "54",
      stars: 5,
      alt: "Silver band",
      photo:
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvtuAAAAABJRU5ErkJggg==",
      permission: true,
    };
    await expect(
      gallery.run({ ...review, permission: false }, db),
    ).rejects.toThrow();
    await expect(
      gallery.run({ ...review, sku: "wrong" }, db),
    ).rejects.toThrow();
    await gallery.run(review, db);
    await expect(gallery.run(review, db)).rejects.toThrow();
    expect(
      await gallery.run({ ...gallery.example, size: "54" }, db),
    ).toHaveLength(1);
    expect(
      await gallery.run({ ...gallery.example, material: "316L" }, db),
    ).toHaveLength(0);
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
import { schedulePostDeliveryReview, planReview } from "../src/features/20.ts";
import { deliverMail } from "../src/features/09.ts";
it("schedules five days after delivery with optional custom delay", () => {
  const data = {
    orderId: "ORD-500",
    deliveredAtIso: "2026-12-01T10:00:00.000Z",
  };
  expect(schedulePostDeliveryReview(data)).toMatchObject({
    provider: "judgeme_loox",
    scheduledForIso: "2026-12-06T10:00:00.000Z",
  });
  expect(
    schedulePostDeliveryReview({ ...data, delayDays: 2 }).scheduledForIso,
  ).toBe("2026-12-03T10:00:00.000Z");
  expect(() =>
    schedulePostDeliveryReview({ ...data, delayDays: -1 }),
  ).toThrow();
});
it("waits for the last parcel, deduplicates and rechecks consent before delivery", async () => {
  const db = await connect();
  try {
    await db.exec(`INSERT INTO preferences(customer,marketing) VALUES('buyer',true);
 INSERT INTO fulfillments(dispatch_key,order_id,supplier,items,delivered_at) VALUES('a','o','first','[]','2026-01-01'),('b','o','last','[]',null);`);
    expect(await planReview(db, "o", "buyer")).toBe(false);
    await db.exec(
      "UPDATE fulfillments SET delivered_at='2026-01-04' WHERE dispatch_key='b'",
    );
    expect(await planReview(db, "o", "buyer")).toBe(true);
    expect(await planReview(db, "o", "buyer")).toBe(false);
    const job = (
      await db.query<{
        due: Date;
        id: string;
        kind: string;
        payload: unknown;
        attempts: number;
      }>("SELECT * FROM jobs")
    ).rows[0];
    expect(job.due.toISOString()).toBe("2026-01-09T00:00:00.000Z");
    await db.exec("UPDATE preferences SET marketing=false");
    let sent = false;
    await deliverMail(db, job, async () => {
      sent = true;
    });
    expect(sent).toBe(false);
  } finally {
    await db.close();
  }
}, 60000);
