import { connection, type ClientSession } from "mongoose";
import { z } from "zod";
import Order = require("../Model/orderModel");
import Shipment = require("../Model/shipmentModel");
import { advanceShipment, tracking, type Shipment as Parcel } from "../Domain/shipment";
import { trackingUrl } from "../Gulf/shipping/link";
import { CjApiError, type CjClient } from "./client";
import { CjOrders, type CjOrderService, type CjDetail } from "./orders";
import { currentCompany, ledger, stages, type Dispatch, type SupplierStage, attempt } from "./fulfillmentLedger";
import { supplierStage } from "./fulfillmentPolicy";

const reviewAfter = 5;
const pollDelay = 2 * 60 * 60_000;
const identifier = z.string().min(1).max(200);
const trackingHint = z.object({
  orderNumber: identifier.nullish(), orderNum: identifier.nullish(), storeOrderNumbers: z.array(identifier).max(100).nullish(),
  orderId: identifier.nullish(), cjOrderId: identifier.nullish(), privateOutboundOrder: z.boolean().optional(),
});

function verify(row: Dispatch, detail: CjDetail) {
  if (detail.isSandbox !== 1 || detail.orderNumber !== row.orderNumber ||
      (row.cjOrderId && ![detail.orderId, detail.cjOrderCode].includes(row.cjOrderId))) {
    throw new CjApiError("CJ order identity mismatch", 409);
  }
  const stage = supplierStage(detail);
  const number = detail.trackNumber ? tracking.safeParse(detail.trackNumber) : null;
  if (number && !number.success) throw new CjApiError("Invalid CJ tracking number", 409);
  return { stage, number: number?.data ?? row.trackingNumber };
}

function stageIndex(status: Dispatch["status"]) {
  return stages.findIndex(stage => stage === status);
}

async function observeParcel(row: Dispatch, number: string, stage: SupplierStage, at: Date, session: ClientSession) {
  const match = { order: row._id, carrier: "CJ" as const };
  const existing = await Shipment.findOne(match).session(session).lean<Parcel>();
  const status = stage === "DELIVERED" ? "DELIVERED" : stage === "SHIPPED" ? "IN_TRANSIT" : "LABEL_CREATED";
  const parcel = { carrier: match.carrier, trackingNumber: number, trackingUrl: trackingUrl(match.carrier, number) };
  const next = advanceShipment(existing, { ...parcel, quantity: row.quantity, status }, at);
  // Overwriting a simulated number must not duplicate a parcel or reset delivery time.
  if (!next && existing?.trackingNumber === number) return;
  await Shipment.updateOne(match, { $set: next ?? parcel }, { upsert: true, runValidators: true, session });
}

// Commit public checkpoints and the merchant's high-water mark together.
// A later read wins over stale events; callbacks themselves are never authoritative.
async function observe(row: Dispatch, detail: CjDetail) {
  const { stage, number } = verify(row, detail);
  const at = new Date();
  const cjOrderId = row.cjOrderId ?? detail.orderId;
  const carrier = detail.logisticName?.slice(0, 100) || row.carrier || "CJ";
  const { dispatch } = ledger();
  const owner = { _id: row._id, company: row.company, revision: row.revision };
  if (stageIndex(stage) < stageIndex(row.lastStage ?? row.status)) {
    await dispatch.updateOne(owner, { $set: { nextCheckAt: new Date(Date.now() + pollDelay) } });
    return;
  }
  await connection.transaction(async session => {
    const saved = await dispatch.updateOne(owner, {
      $set: { status: stage, lastStage: stage, updatedAt: at, cjOrderId, carrier, checks: 0,
        ...(number && { trackingNumber: number }), ...(stage !== "CLOSED" && { nextCheckAt: new Date(Date.now() + pollDelay) }) },
      ...(stage === "CLOSED" && { $unset: { nextCheckAt: 1 } }),
      ...(row.status === "SENDING" && { $push: { attempts: attempt(row, "RECONCILING") } }),
      $inc: { revision: 1 },
    }, { session });
    if (!saved.matchedCount) return;
    if (row.status === stage && row.trackingNumber === number && row.carrier === carrier) return;
    const order = await Order.findOne({
      _id: row._id, cjCompanyId: row.company, paymentProvider: "STRIPE", paymentLive: false, checkoutLive: false,
      orderStatus: { $in: ["PENDING", "SHIPPED", "DELIVERED"] },
    }).session(session);
    if (!order) throw new CjApiError("CJ order no longer linked", 409);
    order.supplierStatus = stage;
    order.carrier = carrier;
    // CJ CLOSED is not evidence of delivery; only an observed delivery starts the return clock.
    if (stage === "SHIPPED" && order.orderStatus === "PENDING") {
      order.orderStatus = "SHIPPED";
      order.shippedAt ??= at;
    }
    if (stage === "DELIVERED") {
      order.orderStatus = "DELIVERED";
      order.deliveredAt ??= at;
    }
    if (number && stage !== "CLOSED" && stage !== "UNPAID") {
      await observeParcel(row, number, stage, at, session);
      order.trackingNumber = number;
    }
    order.deliveryRevision = (order.deliveryRevision ?? 0) + 1;
    await order.save({ session });
  }, { writeConcern: { w: "majority" } });
}

async function pending(row: Dispatch, knownFailure: boolean) {
  const checks = row.checks + 1;
  const review = knownFailure || (checks >= reviewAfter && !row.lastStage);
  await ledger().dispatch.updateOne({ _id: row._id, company: row.company, revision: row.revision }, {
    $set: { checks, updatedAt: new Date(), status: review ? "REVIEW" : row.status === "SENDING" ? "RECONCILING" : row.status,
      ...(!review && { nextCheckAt: new Date(Date.now() + Math.min(pollDelay, 30_000 * 2 ** Math.min(checks, 8))) }) },
    ...(review && { $unset: { nextCheckAt: 1 } }),
    ...(row.status === "SENDING" && { $push: { attempts: attempt(row, "RECONCILING") } }),
    $inc: { revision: 1 },
  });
}

// A crash after CJ accepted create must exclusively issue GET by our stable
// merchant reference. Even several empty lookups never unlock another POST.
export async function recover(service: CjOrderService, row: Dispatch) {
  if (["CLOSED", "FAILED", "RETRY"].includes(row.status)) return;
  if (row.status === "SENDING" && row.nextCheckAt && row.nextCheckAt.getTime() > Date.now()) return;
  try {
    const result = row.cjOrderId ? await service.get(row.cjOrderId) : await service.find(row.orderNumber);
    if (result) await observe(row, result);
    else await pending(row, false);
  } catch (error) {
    await pending(row, error instanceof CjApiError && !error.isTransient && error.statusCode !== 404);
    throw error;
  }
}

export async function reconcileOrder(client: Pick<CjClient, "get" | "post">, orderId: string) {
  const row = await ledger().dispatch.findOne({ _id: orderId, company: currentCompany() });
  if (row) await recover(new CjOrders(client), row);
}

export async function handleTracking(client: Pick<CjClient, "get" | "post">, params: unknown) {
  const hint = trackingHint.safeParse(params);
  if (!hint.success || hint.data.privateOutboundOrder) return;
  const { orderNumber, orderNum, storeOrderNumbers, cjOrderId, orderId } = hint.data;
  const names = [orderNumber, orderNum, ...storeOrderNumbers ?? []].filter((name): name is string => !!name);
  const id = cjOrderId || orderId;
  if (!names.length && !id) return;
  const records = await ledger().dispatch.find({
    company: currentCompany(), ...(names.length ? { orderNumber: { $in: names } } : { cjOrderId: id! }),
  }).toArray();
  const service = new CjOrders(client);
  for (const row of records) await recover(service, row);
}
