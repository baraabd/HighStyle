import { Inject, Injectable } from "@nestjs/common";
import type { ClientSession, Model, Types } from "mongoose";
import type { z } from "zod";
import { PaymentService, type PaymentProvider } from "../payment";
import {
  checked, eligibility, fail, identifier, refundAmount, requestInput, reviewInput, shipmentInput,
  type Purchase, type Request, type Review, type Shipment,
} from "./policy";

type Status = "REQUESTED" | "APPROVED" | "SHIPPED" | "VERIFIED" | "RECEIVED" |
  "REJECTED" | "REFUND_PENDING" | "REFUNDED";
type ReturnRecord = Omit<Request, "orderId"> & {
  order: Types.ObjectId;
  status: Status;
  deadline: Date;
  rma?: string;
  address?: string;
  labelUrl?: string;
  reviewNote?: string;
  approvedAt?: Date;
  carrier?: Shipment["carrier"];
  trackingNumber?: string;
  shippedAt?: Date;
  verifiedAt?: Date;
  receivedAt?: Date;
  deductionMinor?: number;
  refundMinor?: number;
  inspectedAt?: Date;
  refundId?: string;
  refundSucceededAt?: Date;
  refundedAt?: Date;
};

const Order: Model<Purchase & { customer: Types.ObjectId }> = require("../../Model/orderModel");
const ReturnRequest: Model<ReturnRecord> = require("../../Model/returnRequestModel");

async function getOrder(orderId: string, customer?: string) {
  const order = await Order.findOne({
    _id: orderId, bgOrderId: { $exists: true },
    ...(customer !== undefined ? { customer } : {}),
  });
  return order ?? fail("Order not found", 404);
}

async function current(orderId: string) {
  return await ReturnRequest.findOne({ order: orderId }) ?? fail("Return not found", 404);
}

function duplicate(error: unknown) {
  return error instanceof Error && "code" in error && error.code === 11000;
}

function replay(item: ReturnRecord, input: Request) {
  if (item.quantity !== input.quantity || item.reason !== input.reason || item.note !== input.note ||
      JSON.stringify(item.evidence) !== JSON.stringify(input.evidence)) fail("This order already has a return");
  return item;
}

async function move(order: string, from: Status[], status: Status, fields: Partial<ReturnRecord>) {
  const updated = await ReturnRequest.findOneAndUpdate(
    { order, status: { $in: from }, ...(["APPROVED", "SHIPPED"].includes(status) ? { deadline: { $gt: new Date() } } : {}) },
    { $set: { status, ...fields } },
    { returnDocument: "after", runValidators: true },
  );
  if (updated) return updated;
  const existing = await current(order);
  if (existing.status === status && Object.entries(fields).every(([key, value]) =>
    value instanceof Date || existing.get(key) === value)) return existing;
  fail("Return status changed or the shipping deadline passed");
}

type Settlement = Pick<Purchase, "paymentStatus" | "refundedAmountMinor" | "disputedAt" | "paymentProvider"> & {
  _id: Types.ObjectId;
};
type Confirmation = { returnId?: string; refundId?: string; refundMinor?: number };

// Only an authenticated settlement and a provider receipt tied to this
// particular return can finish it. Either event may arrive first.
export async function settleReturn(order: Settlement, session?: ClientSession, confirmation?: Confirmation) {
  const settled = !order.disputedAt && ["REFUNDED", "PARTIALLY_REFUNDED"].includes(order.paymentStatus);
  const expected = { order: order._id, status: "REFUND_PENDING" as const, refundMinor: order.refundedAmountMinor };
  if (confirmation) {
    const { returnId, refundId, refundMinor } = confirmation;
    if (!settled || order.paymentProvider !== "TAP" || !returnId || !refundId ||
        !/^re_[a-zA-Z0-9_]+$/.test(refundId) || !refundMinor || refundMinor !== order.refundedAmountMinor) {
      fail("Invalid Tap refund confirmation");
    }
    const now = new Date();
    const result = await ReturnRequest.updateOne({
      ...expected, _id: checked(identifier, returnId), $or: [{ refundId: { $exists: false } }, { refundId }],
    }, { $set: { status: "REFUNDED", refundId, refundSucceededAt: now, refundedAt: now } },
    { session, runValidators: true });
    if (result.matchedCount !== 1) fail("Tap refund does not match the approved return");
    return;
  }
  if (!settled || order.paymentProvider !== "STRIPE") return;
  await ReturnRequest.updateOne({
    ...expected,
    refundId: { $exists: true }, refundSucceededAt: { $exists: true },
  }, { $set: { status: "REFUNDED", refundedAt: new Date() } }, { session, runValidators: true });
}

function approve(input: Review, item: ReturnRecord, order: Purchase) {
  eligibility(order, item.quantity, new Date(), item.deadline);
  if (!input.rma || !input.address) fail("Supplier authorization and warehouse address are required", 400);
  if (input.deductionMinor && (!input.labelUrl || !input.note)) {
    fail("A return label and the agreed deduction details are required", 400);
  }
  return move(input.orderId, ["REQUESTED"], "APPROVED", {
    rma: input.rma, address: input.address, labelUrl: input.labelUrl || undefined,
    reviewNote: input.note, approvedAt: new Date(), deductionMinor: input.deductionMinor,
    refundMinor: refundAmount(order, item, input.deductionMinor),
  });
}

// Staff may verify or receive a parcel after the deadline. The customer's
// recorded dispatch must still fall within the original delivery window.
function verifyDispatch(order: Purchase, item: ReturnRecord, at: Date) {
  const { carrier, trackingNumber, approvedAt, shippedAt, deadline } = item;
  if (!item.rma || !item.address || !approvedAt || !shippedAt || !deadline ||
      !order.deliveredAt || !(order.deliveredAt <= approvedAt && approvedAt <= shippedAt && shippedAt <= at) ||
      (item.verifiedAt && !(shippedAt <= item.verifiedAt && item.verifiedAt <= at)) ||
      !shipmentInput.safeParse({ orderId: String(item.order), carrier, trackingNumber }).success) {
    fail("Confirm active express tracking and dispatch before the deadline");
  }
  eligibility(order, item.quantity, shippedAt, deadline);
}

@Injectable()
export class ReturnsService {
  constructor(@Inject(PaymentService) private readonly payments: PaymentProvider) {}

  async request(customerId: string, value: z.input<typeof requestInput>) {
    const input = checked(requestInput, value);
    const order = await getOrder(input.orderId, checked(identifier, customerId));
    const { orderId, ...fields } = input;
    const existing = await ReturnRequest.findOne({ order: orderId });
    if (existing) return replay(existing, input);
    const deadline = eligibility(order, input.quantity, new Date());
    try {
      return await ReturnRequest.create({ ...fields, order: order._id, deadline });
    } catch (error) {
      if (!duplicate(error)) throw error;
      return replay(await current(orderId), input);
    }
  }

  async ship(customerId: string, value: z.input<typeof shipmentInput>) {
    const { orderId, carrier, trackingNumber } = checked(shipmentInput, value);
    const order = await getOrder(orderId, checked(identifier, customerId));
    const item = await current(orderId);
    if (item.carrier === carrier && item.trackingNumber === trackingNumber) return item;
    eligibility(order, item.quantity, new Date(), item.deadline);
    if (!item.rma || !item.address) fail("Supplier approval is required before shipping");
    try {
      return await move(orderId, ["APPROVED"], "SHIPPED", { carrier, trackingNumber, shippedAt: new Date() });
    } catch (error) {
      if (duplicate(error)) fail("The tracking reference is already registered");
      throw error;
    }
  }

  async review(value: z.input<typeof reviewInput>) {
    const input = checked(reviewInput, value);
    const { orderId, action } = input;
    const item = await current(orderId);
    if (action === "REJECT") {
      if (!input.note) fail("Explain the reason for rejection", 400);
      return move(orderId, ["REQUESTED", "APPROVED", "SHIPPED", "VERIFIED", "RECEIVED"], "REJECTED", { reviewNote: input.note });
    }
    const order = await getOrder(orderId);
    if (order.disputedAt) fail("Resolve the dispute before continuing");
    const at = new Date();
    switch (action) {
      case "APPROVE":
        return approve(input, item, order);
      case "VERIFY":
        verifyDispatch(order, item, at);
        return move(orderId, ["SHIPPED"], "VERIFIED", { verifiedAt: at });
      case "RECEIVE":
        verifyDispatch(order, item, at);
        if (!item.verifiedAt) fail("Confirm the verification status before receipt");
        return move(orderId, ["VERIFIED"], "RECEIVED", { receivedAt: at });
      case "INSPECT":
        if (item.status === "REFUNDED" || item.status === "REFUND_PENDING") return item;
        if (!item.verifiedAt || !item.receivedAt || !(item.verifiedAt <= item.receivedAt && item.receivedAt <= at)) {
          fail("Confirm receipt before inspection");
        }
        verifyDispatch(order, item, at);
        return this.inspect(orderId);
      case "RETRY":
      case "CONFIRM":
        return this.processRefund(orderId, action === "RETRY");
    }
  }

  private async inspect(orderId: string) {
    const claimed = await ReturnRequest.updateOne(
      { order: orderId, status: "RECEIVED" },
      { $set: { status: "REFUND_PENDING", inspectedAt: new Date() } },
      { runValidators: true },
    );
    if (claimed.modifiedCount) return this.processRefund(orderId, true);
    const latest = await current(orderId);
    if (latest.status === "REFUND_PENDING" || latest.status === "REFUNDED") return latest;
    fail("Return status changed before inspection");
  }

  private async processRefund(orderId: string, submit: boolean) {
    const item = await current(orderId);
    if (item.status === "REFUNDED") return item;
    const order = await getOrder(orderId);
    if (item.status !== "REFUND_PENDING" || !item.inspectedAt || !item.refundMinor || !order.paymentIntentId ||
        order.disputedAt || order.paymentLive !== (process.env.STRIPE_MODE === "live") ||
        item.refundMinor !== refundAmount(order, item, item.deductionMinor ?? 0)) {
      fail("The refund is not approved or requires reconciliation");
    }
    const result = await this.payments.refund({
      orderId, provider: order.paymentProvider, intent: order.paymentIntentId,
      paidMinor: order.amountMinor, amount: item.refundMinor, currency: order.currency,
      reference: String(item._id), startedAt: item.inspectedAt, refundId: item.refundId,
      allowCreate: submit && order.paymentStatus === "PAID" && order.refundedAmountMinor === 0,
    });
    await ReturnRequest.updateOne({
      _id: item._id, status: "REFUND_PENDING", $or: [{ refundId: { $exists: false } }, { refundId: result.id }],
    }, { $set: { refundId: result.id, ...(result.succeeded ? { refundSucceededAt: new Date() } : {}) } });
    return this.refresh(orderId);
  }

  async refresh(orderId: string) {
    const id = checked(identifier, orderId);
    await settleReturn(await getOrder(id));
    return current(id);
  }
}
