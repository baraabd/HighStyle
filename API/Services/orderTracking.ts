import { connection, type ClientSession } from "mongoose";
import { type OrderStatus, type PaymentStatus } from "../Domain/commerceContracts";
import { availableWindows, publishWindows, selectWindow, type DeliveryWindow, type WindowInput } from "../Domain/delivery";
import {
  advanceShipment, canObserve, carrier as carrierName, shipmentStages as statuses, stamps,
  tracking as trackingNumber, type Shipment,
} from "../Domain/shipment";
import { trackingUrl } from "../Gulf/shipping/link";
import Order = require("../Model/orderModel");
import Shipments = require("../Model/shipmentModel");
import { objectId } from "../Security/access";
import CustomError = require("../Utilities/CustomError");
import { fulfillmentOnHold } from "./gracePolicy";

const projection = "orderStatus paymentStatus products.productType products.quantity cjCompanyId bgOrderId disputedAt " +
  "createdAt updatedAt inventoryCommittedAt editUntil cancellationRequestedAt shippedAt deliveredAt canceledAt deliveryRevision deliveryWindows";
type OrderRow = {
  _id: unknown; orderStatus: OrderStatus; paymentStatus: PaymentStatus;
  products: { productType?: string; quantity: number }[];
  cjCompanyId?: unknown; bgOrderId?: number; disputedAt?: Date; createdAt: Date; updatedAt: Date;
  inventoryCommittedAt?: Date; shippedAt?: Date; deliveredAt?: Date; canceledAt?: Date;
  editUntil?: Date; cancellationRequestedAt?: Date;
  deliveryRevision?: number; deliveryWindows?: DeliveryWindow[];
};
type Parcel = Shipment & { updatedAt: Date };
export type StageInput = { stage: string; trackingNumber: string; carrier: string };
type Change = { customer: string; slotId: string } | { windows: WindowInput[] } | StageInput;

function currentStage(order: OrderRow, shipments: Parcel[]) {
  if (order.orderStatus === "CANCELED") return "CANCELED";
  if (["DELIVERED", "COMPLETED"].includes(order.orderStatus)) return "DELIVERED";
  if (shipments.some(row => row.status === "EXCEPTION")) return "EXCEPTION";
  // A partial delivery must never prematurely close the entire order.
  const active = statuses.find(status => status !== "DELIVERED" && shipments.some(row => row.status === status));
  if (active) return active;
  if (order.orderStatus === "SHIPPED") return "IN_TRANSIT";
  return ["PENDING", "FAILED"].includes(order.paymentStatus) ? "PAYMENT_PENDING" : "PREPARING";
}

function timeline(order: OrderRow, shipments: Parcel[], now: Date) {
  const events = new Map<string, Date>();
  function add(stage: string, at?: Date) {
    const prior = events.get(stage);
    if (at && (!prior || at < prior)) events.set(stage, at);
  }
  add("PLACED", order.createdAt);
  if (!order.cancellationRequestedAt && order.inventoryCommittedAt && (!order.editUntil || order.editUntil <= now)) {
    add("PREPARING", order.editUntil ?? order.inventoryCommittedAt);
  }
  if (!shipments.length) add("IN_TRANSIT", order.shippedAt);
  for (const parcel of shipments) {
    for (const stage of statuses) if (stage !== "DELIVERED") add(stage, parcel[stamps[stage]]);
  }
  add("DELIVERED", order.deliveredAt);
  add("CANCELED", order.canceledAt);
  return [...events].sort((a, b) => a[1].getTime() - b[1].getTime())
    .map(([stage, at]) => ({ stage, at: at.toISOString() }));
}

function windowView(slot: DeliveryWindow) {
  return { id: slot.key, start: slot.start.toISOString(), end: slot.end.toISOString() };
}

export function trackingView(order: OrderRow, shipments: Parcel[], now: Date) {
  const held = fulfillmentOnHold(order, now);
  const stage = held ? "PLACED" : currentStage(order, shipments);
  const isPhysical = order.products.some(line => line.productType === "PHYSICAL");
  // Only supplier observations may advance sandbox shipments or promise delivery.
  const open = isPhysical && !order.cjCompanyId && !held && !order.disputedAt && ["PENDING", "SHIPPED"].includes(order.orderStatus)
    && ["PAID", "CASH_ON_DELIVERY"].includes(order.paymentStatus);
  const canSchedule = open && !shipments.some(row => ["OUT_FOR_DELIVERY", "DELIVERED"].includes(row.status));
  const canRecordStage = open && !order.bgOrderId && order.orderStatus === "SHIPPED" && shipments.length <= 1;
  const allowedStages = canRecordStage
    ? statuses.filter(status => status !== "DELIVERED" && canObserve(shipments[0] ?? null, status)) : [];
  const schedule = order.deliveryWindows ?? [];
  const [booked] = schedule;
  const slots = canSchedule ? availableWindows(schedule, now).map(windowView) : [];
  return {
    orderId: String(order._id), orderStatus: order.orderStatus, stage, isPhysical, revision: order.deliveryRevision ?? 0,
    updatedAt: order.updatedAt.toISOString(), events: timeline(order, shipments, now),
    shipments: shipments.map(row => ({ ...row, trackingUrl: trackingUrl(row.carrier, row.trackingNumber) })),
    arrival: open && booked && booked.end > now ? windowView(booked) : null,
    slots, canSchedule, canReschedule: slots.length > 0, canRecordStage, allowedStages,
  };
}

async function load(id: string, customer?: string, session: ClientSession | null = null) {
  const scope = { _id: objectId(id, "Order"), ...(customer === undefined ? {} : { customer: objectId(customer, "Customer") }) };
  const order = await Order.findOne(scope).select(projection).session(session).lean<OrderRow>();
  if (!order) throw new CustomError("Order not found", 404);
  const shipments = await Shipments.find({ order: scope._id }).sort({ createdAt: 1, _id: 1 }).session(session).lean<Parcel[]>();
  return { order, shipments, scope };
}

export async function readTracking(id: string, customer?: string) {
  const { order, shipments } = await load(id, customer);
  return trackingView(order, shipments, new Date());
}

function localObservation(input: StageInput, order: OrderRow, previous: Parcel | undefined, now: Date) {
  const carrier = carrierName.safeParse(input.carrier);
  const number = trackingNumber.safeParse(input.trackingNumber);
  const status = statuses.find(item => item === input.stage);
  if (!carrier.success || !number.success || !status) throw new CustomError("Invalid parcel", 400);
  if (previous && (previous.carrier !== carrier.data || previous.trackingNumber !== number.data)) {
    throw new CustomError("Cannot replace an active tracking number", 409);
  }
  const quantity = order.products.reduce((sum, line) => sum + (line.productType === "PHYSICAL" ? line.quantity : 0), 0);
  const next = advanceShipment(previous ?? null, {
    carrier: carrier.data, trackingNumber: number.data, trackingUrl: trackingUrl(carrier.data, number.data), status, quantity,
  }, now);
  if (!next) throw new CustomError("Invalid parcel transition", 409);
  return next;
}

// Both the supplier poller and manual fulfillment write the parent order.
// A racing observation forces a transaction retry and full eligibility recheck.
export async function changeTracking(id: string, revision: number, change: Change) {
  return connection.transaction(async session => {
    const customer = "customer" in change ? change.customer : undefined;
    const { order, shipments, scope } = await load(id, customer, session);
    const now = new Date();
    const current = trackingView(order, shipments, now);
    if (current.revision !== revision) throw new CustomError("Delivery changed; refresh and retry", 409);
    let update: { deliveryWindows: DeliveryWindow[] } | Pick<Shipment, "carrier" | "trackingNumber">;
    if ("stage" in change) {
      if (!current.allowedStages.some(status => status === change.stage)) throw new CustomError("Invalid parcel transition", 409);
      const next = localObservation(change, order, shipments[0], now);
      const { carrier, trackingNumber } = next;
      await Shipments.updateOne({ order: scope._id, carrier, trackingNumber }, { $set: next },
        { upsert: true, runValidators: true, session });
      update = { carrier, trackingNumber };
    } else {
      if (!current.canSchedule) throw new CustomError("Delivery scheduling closed", 409);
      const deliveryWindows = "windows" in change
        ? publishWindows(change.windows, now)
        : selectWindow(order.deliveryWindows ?? [], change.slotId, now);
      update = { deliveryWindows };
    }
    const result = await Order.updateOne(scope, { $set: update, $inc: { deliveryRevision: 1 } }, { session, runValidators: true });
    if (result.modifiedCount !== 1) throw new CustomError("Order changed; refresh and retry", 409);
    const refreshed = await load(id, customer, session);
    return trackingView(refreshed.order, refreshed.shipments, now);
  });
}
