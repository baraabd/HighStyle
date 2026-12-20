import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import express = require("express");
import { Types } from "mongoose";
import Customer = require("../Model/customerModel");
import Order = require("../Model/orderModel");
import ReceiptOutbox = require("../Model/receiptOutboxModel");
import { accountRoutes } from "../Routes/accountRoutes";
import { acknowledge, preferences, preferenceValues, purchases, suggestions, updateWarranty } from "../Services/customerAccount";
import { dispatchReceipts, receiptContent } from "../Services/receiptOutbox";
import { disposableDatabase } from "./helpers/database";

const id = "e".repeat(24);
const other = "a".repeat(24);

test("account preferences default to private, preserving transactional deliveries", () => {
  const defaults = { recommendations: false, personalizedAds: false, deliveryUpdates: true };
  assert.deepEqual(preferenceValues({}), defaults);
  assert.deepEqual(preferenceValues(new Customer()), defaults);
  assert.deepEqual(preferenceValues({ ...defaults, deliveryUpdates: false }), { ...defaults, deliveryUpdates: false });
});

test("account input and session ownership are checked before model access", async t => {
  const app = express();
  app.use(express.json());
  app.use(accountRoutes(async () => ({ principalType: "customer", userId: id, user: { _id: id } })));
  app.use((err: { statusCode?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.sendStatus(err.statusCode ?? 500);
  });
  const server = app.listen(0, "127.0.0.1");
  t.after(() => { server.close(); });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = "http://127.0.0.1:" + address.port + "/";
  const headers = { "X-HighStyle-Client": "storefront", "Content-Type": "application/json" };
  assert.equal((await fetch(base + id + "/preferences")).status, 403);
  assert.equal((await fetch(base + other + "/purchases", { headers })).status, 403);
  assert.equal((await fetch(base + id + "/purchases?before=bad", { headers })).status, 400);
  const invalid = [
    ["preferences", { key: "authVersion", value: true }],
    ["preferences", { key: "recommendations", value: "false" }],
    ["warranty", { orderId: id, lineId: other, date: "2027-02-29" }],
    ["warranty", { orderId: id, lineId: other, date: null, customer: other }],
  ] as const;
  for (const [path, body] of invalid) {
    const response = await fetch(base + id + "/" + path, { method: "PATCH", headers, body: JSON.stringify(body) });
    assert.equal(response.status, 400);
  }
});

test("delivery notices link to the configured store without mutating state from email", t => {
  const saved = { ...process.env };
  t.after(() => { process.env = saved; });
  process.env.HIGHSTYLE_MAISON_ENABLED = "true";
  process.env.FRONTEND_URL = "https://shop.example";
  const order = { _id: id, checkoutSuccessUrl: "https://unused.invalid/ar/page/order-success", products: [] };
  const task = { _id: "tracking:x:1", trackingStatus: "DELIVERED", trackingNumber: "12345678", carrier: "UPS" };
  const notice = receiptContent(order, task);
  assert.ok(notice.html.includes("https://shop.example/ar/page/account/profile?purchase=" + id));
  assert.doesNotMatch(notice.text, /unused\.invalid|\/received/);
  process.env.HIGHSTYLE_MAISON_ENABLED = "false";
  assert.doesNotMatch(receiptContent(order, task).html, /account\/profile/);
});

test("purchase records, warranty notes, acknowledgements and send-time consent are owner scoped", {
  skip: process.env.RUN_DB_TESTS !== "true" && "Requires an isolated replica set",
}, async t => {
  t.after(await disposableDatabase());
  const customer = await Customer.create({
    firstname: "Test", lastname: "Owner", email: "owner@example.invalid", password: "unused",
  });
  const buyer = String(customer._id);
  const order = await Order.create({
    customer: customer._id, orderStatus: "SHIPPED", paymentStatus: "PAID",
    finalTotal: 20, amountMinor: 2000, currency: "usd",
    products: [{ title: "Test", productId: new Types.ObjectId(), productType: "PHYSICAL", quantity: 1 }],
  });
  const orderId = String(order._id);
  assert.deepEqual(await suggestions(buyer), []);
  await assert.rejects(acknowledge(buyer, orderId), { statusCode: 404 });
  await Order.updateOne({ _id: order._id }, { $set: { orderStatus: "DELIVERED" } });
  await acknowledge(buyer, orderId);
  const before = (await purchases(buyer)).purchases[0];
  assert.ok(before.receivedAt);
  const line = before.items[0].id;
  assert.ok(line);
  await updateWarranty(buyer, orderId, line, "2028-02-29");
  await acknowledge(buyer, orderId);
  const after = (await purchases(buyer, orderId)).purchases[0];
  assert.equal(after.receivedAt, before.receivedAt);
  assert.equal(after.items[0].warrantyReminder, "2028-02-29");
  assert.equal((await purchases(other, orderId)).purchases.length, 0);
  await assert.rejects(updateWarranty(other, orderId, line, null), { statusCode: 404 });
  await assert.rejects(acknowledge(other, orderId), { statusCode: 404 });
  await updateWarranty(buyer, orderId, line, null);
  assert.equal((await purchases(buyer)).purchases[0].items[0].warrantyReminder, null);
  await ReceiptOutbox.create([
    { _id: "payment", order: order._id },
    { _id: "parcel", order: order._id, trackingStatus: "DELIVERED", trackingNumber: "12345678", carrier: "DHL" },
  ]);
  await preferences(buyer, { key: "deliveryUpdates", value: false });
  const receipts: string[] = [];
  assert.equal(await dispatchReceipts({ sendMail: async message => { receipts.push(message.subject); } }), 1);
  assert.deepEqual(receipts, ["HighStyle payment confirmation"]);
  assert.equal((await ReceiptOutbox.findById("parcel").orFail()).status, "suppressed");
});
