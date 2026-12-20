import { once } from "node:events";
import assert from "node:assert/strict";
import test from "node:test";
import express = require("express");
import { Types } from "mongoose";
import Order = require("../Model/orderModel");
import { checkoutContext } from "../Routes/checkoutContext";
import { disposableDatabase } from "./helpers/database";

test("checkout defaults and quoted shipping are isolated by customer, settlement and market", {
  skip: process.env.RUN_DB_TESTS !== "true", timeout: 30_000,
}, async t => {
  t.after(await disposableDatabase());
  const previous = process.env.GULF_ENABLED;
  process.env.GULF_ENABLED = "true";
  t.after(() => {
    if (previous === undefined) delete process.env.GULF_ENABLED;
    else process.env.GULF_ENABLED = previous;
  });
  const customer = new Types.ObjectId();
  const foreign = new Types.ObjectId();
  const shippingAddress = { country: "SA", street: "Al Noor", city: "Riyadh", state: "Riyadh", postalCode: "12345" };
  const estimate = { carrier: "DHL", deliveryDaysMin: 2, deliveryDaysMax: 4 };
  const base = {
    ...estimate, shippingAddress, recipientFirst: "Buyer", recipientLast: "Test", shortAddress: "ABCD1234",
    phone: "+966555555555", paymentStatus: "PAID" as const, paymentMethod: "TAMARA" as const,
    checkoutUrl: "https://provider.invalid/private",
  };
  const paid = await Order.create({ ...base, customer, bgOrderId: 10 });
  const other = await Order.create({ ...base, customer: foreign, bgOrderId: 11 });
  await Order.create({ ...base, customer, bgOrderId: 12, paymentStatus: "PENDING", recipientFirst: "Unpaid" });
  const domestic = await Order.create({ ...base, customer, cart: new Types.ObjectId(), sellerDays: 4 });

  const app = express();
  app.use(checkoutContext(async () => ({ principalType: "customer", userId: String(customer), user: { _id: customer } })));
  const listener = app.listen(0, "127.0.0.1");
  t.after(async () => {
    listener.closeAllConnections();
    await new Promise<void>(resolve => listener.close(() => resolve()));
  });
  await once(listener, "listening");
  const bound = listener.address();
  assert.ok(bound && typeof bound !== "string");
  const read = (path: string, id = customer) => fetch("http://127.0.0.1:" + bound.port + path, {
    headers: { "X-HighStyle-Client": "storefront", "X-HighStyle-Customer": String(id) },
  });
  assert.equal((await read("/last", foreign)).status, 403);
  assert.equal((await read("/last?country=ZZ")).status, 400);
  assert.equal(await (await read("/last?country=AE")).json(), null);
  assert.deepEqual(await (await read("/last")).json(), shippingAddress);
  assert.deepEqual(await (await read("/last?country=SA")).json(), {
    ...shippingAddress, firstName: "Buyer", lastName: "Test", shortAddress: "ABCD1234",
    phone: base.phone, paymentMethod: "TAMARA",
  });
  assert.equal(await (await read("/window/" + other._id)).json(), null);
  assert.deepEqual(await (await read("/window/" + paid._id)).json(), estimate);
  assert.deepEqual(await (await read("/window/" + domestic._id)).json(), { sellerDays: 4 });
});
