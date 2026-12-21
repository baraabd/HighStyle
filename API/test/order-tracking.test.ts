import test from "node:test";
import assert from "node:assert/strict";
import { Types } from "mongoose";
import { availableWindows, publishWindows, selectWindow } from "../Domain/delivery";
import { readTracking, changeTracking, trackingView } from "../Services/orderTracking";
import Order = require("../Model/orderModel");
import Customer = require("../Model/customerModel");
import Shipment = require("../Model/shipmentModel");
import resolver = require("../GraphQL/Resolver/trackingResolver");
import orderResolver = require("../GraphQL/Resolver/orderResolver");
import sales = require("../GraphQL/Resolver/salesResolver");
import { disposableDatabase } from "./helpers/database";

const now = new Date("2028-01-03T08:00:00Z");
function offer(start: number, end: number, base = now) {
  const hour = (value: number) => new Date(base.getTime() + value * 3_600_000).toISOString();
  return { start: hour(start), end: hour(end) };
}
const order = {
  _id: new Types.ObjectId(), products: [{ productType: "PHYSICAL", quantity: 2 }],
  orderStatus: "SHIPPED", paymentStatus: "PAID",
  createdAt: new Date(0), inventoryCommittedAt: new Date(1000), updatedAt: now,
  deliveryWindows: publishWindows([offer(2, 4), offer(5, 6), offer(1, 2)], now),
} as const satisfies Parameters<typeof trackingView>[0];
const parcel = {
  quantity: 1, carrier: "DHL", trackingNumber: "SHIP-123", trackingUrl: "https://example.invalid",
  observation: 1, status: "IN_TRANSIT", inTransitAt: now, updatedAt: now,
} as const;

test("operations publish precise nonoverlapping UTC slots, only live offered IDs are selectable", () => {
  const { deliveryWindows: windows } = order;
  assert.deepEqual(availableWindows(windows, now), [windows[2], windows[1]]);
  assert.equal(selectWindow(windows, windows[1].key, now)[0], windows[1]);
  assert.throws(() => selectWindow(windows, windows[1].key, windows[0].start), { statusCode: 409 });
  assert.throws(() => selectWindow(windows, "other-order", now), { statusCode: 409 });
  assert.throws(() => selectWindow(windows, windows[0].key, now), { statusCode: 409 });
  const invalid = [[offer(-1, 1)], [offer(1, 1.1)], [offer(1, 26)], [offer(1, 3), offer(2, 5)],
    [offer(2, 5), offer(2, 5)], [offer(2160, 2161)], [{ ...offer(1, 3), start: "invalid" }],
    Array.from({ length: 9 }, (_, i) => offer(i + 1, i + 2))];
  for (const candidate of invalid) assert.throws(() => publishWindows(candidate, now), { statusCode: 400 });
});

test("split parcels preserve true checkpoints, ignore stored links and close rescheduling once delivery starts", () => {
  const other = { ...parcel, status: "DELIVERED" as const, deliveredAt: now, trackingNumber: "OTHER" };
  const view = trackingView(order, [other, parcel], now);
  assert.equal(view.stage, "IN_TRANSIT");
  assert.deepEqual(view.events.map(event => event.stage), ["PLACED", "PREPARING", "IN_TRANSIT"]);
  assert.equal(new URL(view.shipments[0].trackingUrl).hostname, "www.dhl.com");
  assert.equal(view.canReschedule, false);
  assert.equal(view.canRecordStage, false);
  const local = trackingView(order, [parcel], now);
  assert.equal(local.canReschedule, true);
  assert.deepEqual(local.allowedStages, ["CUSTOMS_CLEARANCE", "OUT_FOR_DELIVERY", "EXCEPTION"]);
  assert.equal(local.arrival?.start, offer(2, 4).start);
  assert.equal(trackingView(order, [{ ...parcel, status: "OUT_FOR_DELIVERY" }], now).canSchedule, false);
  assert.equal(trackingView({ ...order, bgOrderId: 12 }, [parcel], now).canRecordStage, false);
  assert.equal(trackingView(order, [], order.deliveryWindows[0].end).arrival, null);
});

test("sandbox returns start at recorded delivery and never appear on other purchases", () => {
  const { isCjSandbox, cjReturnUntil } = orderResolver.Order;
  const cjCompanyId = new Types.ObjectId();
  assert.equal(isCjSandbox({}), false);
  assert.equal(isCjSandbox({ cjCompanyId }), true);
  assert.equal(cjReturnUntil({ deliveredAt: now }), null);
  assert.equal(cjReturnUntil({ cjCompanyId }), null);
  assert.equal(cjReturnUntil({ cjCompanyId, deliveredAt: now }), "2028-01-17T08:00:00.000Z");
});

test("supplier observations remain visible but local delivery controls cannot override them", () => {
  const view = trackingView({ ...order, cjCompanyId: new Types.ObjectId() }, [{ ...parcel, carrier: "CJ" }], now);
  assert.equal(view.stage, "IN_TRANSIT");
  assert.equal(view.shipments[0].trackingNumber, parcel.trackingNumber);
  assert.doesNotMatch(view.shipments[0].trackingUrl, /^https?:/);
  assert.deepEqual([view.canSchedule, view.canReschedule, view.canRecordStage, view.arrival, view.slots, view.allowedStages],
    [false, false, false, null, [], []]);
});

test("delivery stays on hold while customers can edit or a refund is pending", () => {
  const pending = { ...order, orderStatus: "PENDING" as const, editUntil: now };
  const before = new Date(now.getTime() - 1);
  const cancel = { ...pending, cancellationRequestedAt: before };
  for (const held of [trackingView(pending, [], before), trackingView(cancel, [], now)]) {
    assert.equal(held.stage, "PLACED");
    assert.equal(held.canSchedule, false);
    assert.equal(held.arrival, null);
    assert.deepEqual(held.events.map(event => event.stage), ["PLACED"]);
  }
  const released = trackingView(pending, [], now);
  assert.equal(released.stage, "PREPARING");
  assert.equal(released.canSchedule, true);
  assert.equal(released.events.at(-1)?.at, now.toISOString());
  const canceled = trackingView({ ...cancel, orderStatus: "CANCELED", canceledAt: now }, [], now);
  assert.deepEqual(canceled.events.map(event => event.stage), ["PLACED", "CANCELED"]);
});

test("digital, disputed, unpaid and closed orders do not allow booking or local stage updates", () => {
  for (const row of [
    { ...order, products: [{ productType: "DIGITAL", quantity: 1 }] }, { ...order, disputedAt: now },
    { ...order, paymentStatus: "PENDING" as const }, { ...order, orderStatus: "DELIVERED" as const },
    { ...order, orderStatus: "CANCELED" as const },
  ]) {
    const view = trackingView(row, [], now);
    assert.deepEqual([view.arrival, view.canSchedule, view.canRecordStage, view.canReschedule, view.slots],
      [null, false, false, false, []]);
  }
});

test("tracking access requires a customer or authorized platform operator", () => {
  const userId = String(order._id);
  const customer = { userId, principalType: "customer", user: { _id: userId } };
  const args = { orderId: userId, revision: 0 };
  assert.throws(() => resolver.Query.orderTracking(null, args, {}), { statusCode: 401 });
  assert.throws(() => resolver.Query.manageOrderTracking(null, args, customer), { statusCode: 403 });
  assert.throws(() => resolver.Mutation.setDeliveryWindows(null, { ...args, windows: [] }, customer), { statusCode: 403 });
  assert.throws(() => resolver.Mutation.recordParcelStage(null, { ...args, ...parcel, stage: "DELIVERED" }, customer),
    { statusCode: 403 });
});

test("MongoDB rescheduling is owner-scoped, atomic and synchronized with local delivery", {
  skip: process.env.RUN_DB_TESTS !== "true" && "Requires an isolated replica set",
}, async t => {
  t.after(await disposableDatabase());
  const owner = new Types.ObjectId();
  await Customer.create({ _id: owner, firstname: "Test", lastname: "Customer", email: "track@example.invalid", password: "unused" });
  const customer = String(owner);
  const other = String(new Types.ObjectId());
  const stored = await Order.create({ products: order.products, customer, paymentStatus: "PAID", orderStatus: "SHIPPED" });
  const id = String(stored._id);
  await assert.rejects(readTracking(id, other), { statusCode: 404 });
  const base = new Date();
  const windows = [offer(1, 2, base), offer(3, 4, base), offer(5, 6, base)];
  const published = await changeTracking(id, 0, { windows });
  const slotId = published.slots[0].id;
  await assert.rejects(changeTracking(id, 1, { customer: other, slotId }), { statusCode: 404 });
  await assert.rejects(changeTracking(id, 1, { customer, slotId: "forged" }), { statusCode: 409 });
  const races = await Promise.allSettled(published.slots.map(slot => changeTracking(id, 1, { customer, slotId: slot.id })));
  assert.equal(races.filter(row => row.status === "fulfilled").length, 1);
  const saved = await readTracking(id, customer);
  assert.equal(saved.revision, 2);
  assert.ok(published.slots.some(row => row.id === saved.arrival?.id));
  const observation = { trackingNumber: "PARCEL-123", carrier: "DHL", stage: "CUSTOMS_CLEARANCE" };
  await changeTracking(id, 2, observation);
  await assert.rejects(changeTracking(id, 3, { ...observation, stage: "IN_TRANSIT" }), { statusCode: 409 });
  await assert.rejects(changeTracking(id, 3, { ...observation, stage: "DELIVERED" }), { statusCode: 409 });
  await changeTracking(id, 3, { ...observation, stage: "OUT_FOR_DELIVERY" });
  await assert.rejects(changeTracking(id, 4, { customer, slotId: saved.slots[0].id }), { statusCode: 409 });
  await sales.Mutation.updateOrderStatus(null, { orderId: id, orderStatus: "DELIVERED", paymentStatus: "PAID" });
  const final = await readTracking(id, customer);
  assert.equal(final.stage, "DELIVERED");
  assert.equal(final.shipments[0].status, "DELIVERED");
  assert.equal(final.events.at(-1)?.at, (await Shipment.findOne({ order: id }).orFail()).deliveredAt?.toISOString());
  assert.equal(final.arrival, null);
});
