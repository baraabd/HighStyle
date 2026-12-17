import { Injectable } from "@nestjs/common";
import type { Model, Types } from "mongoose";
import { check, scaleFor } from "./pricing";
import { returnDeadline } from "./returns/policy";
import { supplierWritesApproved } from "./catalog/supplier";
import { productId } from "./address";

type OrderRow = {
  _id: Types.ObjectId; bgOrderId: number; externalOrderId?: number; createdAt: Date; customer: Types.ObjectId;
  inventoryStatus: string; reservationError?: string;
  paymentStatus: string; disputedAt?: Date; authorizedAt?: Date; orderStatus: string; dispatchStatus: string;
  dispatchLog?: string[]; dispatchError?: string; dispatchAttempts: number; trackingError?: string; labelStatus?: string; ownLabel: boolean; paymentLive: boolean;
  supplierStatus?: string; bgInvoice: string; bgHsCode: string; shippingAddress: { country: string }; carrier: string;
  products: { quantity: number; title: string }[]; amountMinor: number; shippingMinor: number; refundedAmountMinor: number;
  currency: string; deliveredAt?: Date; bgReturnable: boolean;
};
type Linked = { order: Types.ObjectId };
const orders: Model<OrderRow> = require("../Model/orderModel");
const shipments: Model<Linked> = require("../Model/shipmentModel");
const requests: Model<Linked> = require("../Model/returnRequestModel");
const runs: Model<{ company: Types.ObjectId; createdAt: Date }> = require("../Model/syncRunModel");

const summaryFields = [
  "createdAt", "paymentStatus", "disputedAt", "authorizedAt", "orderStatus", "dispatchStatus",
  "shippingAddress.country", "carrier", "amountMinor", "shippingMinor", "refundedAmountMinor",
  "currency", "products.quantity", "products.title", "deliveredAt", "bgReturnable",
];
const operationsFields = [...summaryFields, "inventoryStatus", "paymentLive", "ownLabel", "dispatchError",
  "labelStatus", "reservationError", "bgOrderId", "externalOrderId", "dispatchLog", "dispatchAttempts",
  "trackingError", "supplierStatus", "bgInvoice", "bgHsCode"];

function payment(order: OrderRow) {
  if (order.disputedAt) return "DISPUTED";
  if (order.paymentStatus === "PAID") return "CAPTURED";
  if (order.paymentStatus === "PENDING" && order.authorizedAt) return "AUTHORIZED";
  return order.paymentStatus;
}

function view(order: OrderRow, admin: boolean, parcels: Linked[], request?: Linked) {
  const { _id, createdAt, orderStatus, dispatchStatus, carrier, amountMinor, shippingMinor, refundedAmountMinor,
    deliveredAt, bgReturnable, products } = order;
  const paymentStatus = payment(order);
  const canDispatch = admin && order.inventoryStatus === "COMMITTED" && order.paymentLive === true && paymentStatus === "CAPTURED" &&
    process.env.GULF_DISPATCH_ENABLED === "true" && supplierWritesApproved();
  const canUploadLabel = canDispatch && process.env.GULF_CUSTOM_LABELS_ENABLED === "true" && order.ownLabel &&
    dispatchStatus === "SENT" && !order.dispatchError &&
    (!order.labelStatus || ["RETRY", "REVIEW", "SENDING"].includes(order.labelStatus)) &&
    orderStatus === "PENDING" && parcels.length === 0;
  return {
    orderId: String(_id), createdAt, paymentStatus, orderStatus, dispatchStatus,
    country: order.shippingAddress.country, carrier, amountMinor, shippingMinor, refundedAmountMinor,
    currency: order.currency.toUpperCase(), scale: scaleFor(order.currency), quantity: products[0].quantity,
    title: products[0].title, deliveredAt, returnable: bgReturnable === true,
    returnDeadline: deliveredAt ? returnDeadline(deliveredAt) : null,
    shipments: parcels, returnRequest: request, canUploadLabel, canDispatch,
    ...(admin ? {
      reconciliationPending: order.inventoryStatus === "RESERVED" && Boolean(order.reservationError),
      bgOrderId: order.bgOrderId, externalOrderId: order.externalOrderId, dispatchError: order.dispatchError,
      dispatchLog: order.dispatchLog, dispatchAttempts: order.dispatchAttempts, trackingError: order.trackingError, labelStatus: order.labelStatus,
      supplierStatus: order.supplierStatus, invoice: order.bgInvoice, hsCode: order.bgHsCode,
    } : {}),
  };
}

async function enrich(rows: OrderRow[], admin: boolean) {
  if (!rows.length) return [];
  const filter = { order: { $in: rows.map(row => row._id) } };
  const [parcels, returns] = await Promise.all([
    shipments.find(filter).sort({ createdAt: 1 }).lean(),
    requests.find(filter).select(admin ? "" : "-evidence -refundId").lean(),
  ]);
  const grouped = new Map<string, Linked[]>();
  for (const parcel of parcels) {
    const key = String(parcel.order);
    const list = grouped.get(key) ?? [];
    list.push(parcel);
    grouped.set(key, list);
  }
  const byOrder = new Map(returns.map(row => [String(row.order), row]));
  return rows.map(row => view(row, admin, grouped.get(String(row._id)) ?? [], byOrder.get(String(row._id))));
}

@Injectable()
export class OperationsService {
  async journey(customer: string, orderId: string) {
    check(productId.safeParse(orderId).success, "Invalid order identifier");
    const row = await orders.findOne({ _id: orderId, customer, bgOrderId: { $exists: true } }).select(summaryFields).lean();
    return row ? (await enrich([row], false))[0] : null;
  }

  async list(skip: number, limit: number) {
    return enrich(await orders.find({ bgOrderId: { $exists: true } }).sort({ createdAt: -1, _id: -1 })
      .select(operationsFields).skip(skip).limit(limit).lean(), true);
  }

  async runs() {
    check(productId.safeParse(process.env.GULF_COMPANY_ID).success, "Missing catalog owner", 503);
    return runs.find({ company: process.env.GULF_COMPANY_ID }).sort({ createdAt: -1 }).limit(20);
  }
}
