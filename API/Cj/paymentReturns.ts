import { connection, Types } from "mongoose";
import { z } from "zod";
import Order = require("../Model/orderModel");
import { objectId, pagination } from "../Security/access";
import { checked, fail, identifier, note, returnDeadline, returnFields, sufficientEvidence } from "../Gulf/returns/policy";
import { refundStripe, type RefundCommand } from "../Services/stripeReturn";
import { recordCjRefund } from "../Services/paymentSettlement";
import { cjCompanyId } from "./access";
import { requireCjPayment } from "./paymentPolicy";
import { DeferCjTask, enqueueCj } from "./tasks";

export const cjReturnInput = z.strictObject({
  ...returnFields, lineIndex: z.int().min(0).max(99),
}).refine(sufficientEvidence);
const review = z.strictObject({ returnId: identifier, action: z.enum(["APPROVE", "REJECT"]), note })
  .refine(input => input.action === "APPROVE" || input.note.length > 0);

type Purchase = InstanceType<typeof Order>;
type Claim = NonNullable<Purchase["cjReturns"]>[number];
type Summary = {
  _id: Types.ObjectId;
  products: { title?: string | null }[];
};
type Item = Pick<Claim, "_id" | "lineIndex" | "quantity" | "status" | "reason" | "note" | "reviewNote" |
  "refundMinor" | "evidence" | "createdAt">;
const durable = { readConcern: { level: "snapshot" as const }, writeConcern: { w: "majority" as const } };

function describe(order: Summary, item: Item) {
  const { _id, lineIndex, quantity, status, reason, note, reviewNote, evidence, refundMinor, createdAt } = item;
  return {
    id: String(_id), orderId: String(order._id), lineIndex, quantity, status, reason, note, reviewNote,
    evidence, refundMinor, createdAt: createdAt.toISOString(), title: order.products[lineIndex]?.title ?? "",
    // No real dispute is filed by a simulated order. The operator owns this step.
    supplierReview: status === "REFUND_PENDING" || status === "REFUNDED",
  };
}

export async function customerCjReturns(customerId: string, orderId: string) {
  const order = await Order.findOne({
    _id: objectId(orderId), customer: objectId(customerId), cjCompanyId: cjCompanyId(),
  }).select("_id products.title cjReturns").lean();
  if (!order) fail("Order not found", 404);
  return (order.cjReturns ?? []).map(item => describe(order, item));
}

export async function listCjReturns(companyId: string, page = 1, limit = 25) {
  const { skip } = pagination(page, limit);
  const rows = await Order.aggregate<Summary & { cjReturns: Item }>([
    { $match: { cjCompanyId: new Types.ObjectId(objectId(companyId)), "cjReturns._id": { $exists: true } } },
    { $project: { cjReturns: 1, "products.title": 1 } },
    { $unwind: "$cjReturns" },
    { $sort: { "cjReturns.createdAt": -1, "cjReturns._id": -1 } },
    { $skip: skip }, { $limit: limit },
  ]);
  return rows.map(row => describe(row, row.cjReturns));
}

function amountFor(order: Purchase, item: { quantity: number; lineIndex: number }, at: Date) {
  const line = order.products[item.lineIndex];
  if (!line?.cjVid || line.productType !== "PHYSICAL" || String(line.cjCompanyId) !== String(order.cjCompanyId) ||
      !line.unitAmountMinor || line.quantity < item.quantity || line.totalAmountMinor !== line.unitAmountMinor * line.quantity) {
    fail("Invalid CJ order line", 400);
  }
  if (!order.deliveredAt || order.deliveredAt > at || returnDeadline(order.deliveredAt) <= at ||
      !["DELIVERED", "COMPLETED"].includes(order.orderStatus)) {
    fail("Return requests require delivery within the last 14 days");
  }
  const amount = line.unitAmountMinor * item.quantity;
  if (order.disputedAt || !order.paymentIntentId || !order.transaction || order.inventoryStatus !== "COMMITTED" ||
      !order.cjCompanyId || order.paymentProvider !== "STRIPE" || order.paymentLive !== false ||
      order.checkoutLive !== false || order.walletMinor || order.currency !== "usd" || !order.amountMinor ||
      !Number.isSafeInteger(amount) || amount <= 0 || amount > order.amountMinor) {
    fail("Payment requires reconciliation");
  }
  return amount;
}

function previous(order: Purchase) {
  return (order.cjReturns ?? []).filter(item => item.status === "REFUNDED").map(item => {
    if (!item.refundId) fail("Missing refund receipt");
    return { id: item.refundId, amount: item.refundMinor, reference: String(item._id) };
  });
}

// Server-captured line price only. The buyer cannot choose the amount, currency,
// payment intent, destination account or merchant. Enforce one claim per line.
export async function requestCjReturn(customerId: string, value: unknown) {
  const input = checked(cjReturnInput, value);
  const { lineIndex, quantity, reason, note, evidence } = input;
  return connection.transaction(async session => {
    const order = await Order.findOne({
      _id: input.orderId, customer: objectId(customerId), cjCompanyId: cjCompanyId(),
    }).select("+cjReturns").session(session);
    if (!order) fail("Order not found", 404);
    const existing = order.cjReturns?.find(item => item.lineIndex === lineIndex);
    if (existing) {
      if (existing.quantity !== quantity || existing.reason !== reason || existing.note !== note ||
          JSON.stringify(existing.evidence) !== JSON.stringify(evidence)) fail("This item already has a return");
      return describe(order, existing);
    }
    const createdAt = new Date();
    const refundMinor = amountFor(order, input, createdAt);
    if (!["PAID", "PARTIALLY_REFUNDED"].includes(order.paymentStatus) ||
        refundMinor + order.refundedAmountMinor > (order.amountMinor ?? 0)) fail("Payment already refunded");
    const id = new Types.ObjectId();
    const claim = { _id: id, lineIndex, quantity, reason, note, evidence, refundMinor, createdAt, status: "REQUESTED" as const };
    const result = await Order.updateOne(
      { _id: order._id, "cjReturns.lineIndex": { $ne: lineIndex } },
      { $push: { cjReturns: claim } }, { session, runValidators: true },
    );
    if (!result.modifiedCount) fail("Return changed, refresh and retry");
    return describe(order, claim);
  }, durable);
}

export async function reviewCjReturn(companyId: string, staffId: string, value: unknown) {
  const { returnId, action, note: reviewNote } = checked(review, value);
  return connection.transaction(async session => {
    const order = await Order.findOne({
      cjCompanyId: objectId(companyId), "cjReturns._id": returnId,
    }).select("+cjReturns").session(session);
    const item = order?.cjReturns?.find(row => String(row._id) === returnId);
    if (!order || !item) fail("Return not found", 404);
    const approve = action === "APPROVE";
    if (item.status !== "REQUESTED") {
      if (approve !== (item.status !== "REJECTED") || item.reviewNote !== reviewNote) fail("Return already reviewed");
      return describe(order, item);
    }
    if (approve) {
      requireCjPayment(order.cjCompanyId);
      // Serialize partial refunds against one payment. Any external refund must
      // be reconciled before a second operator may release additional money.
      if (amountFor(order, item, item.createdAt) !== item.refundMinor ||
          order.cjReturns?.some(row => row.status === "REFUND_PENDING") ||
          !["PAID", "PARTIALLY_REFUNDED"].includes(order.paymentStatus) ||
          previous(order).reduce((sum, row) => sum + row.amount, 0) !== order.refundedAmountMinor ||
          order.refundedAmountMinor + item.refundMinor > (order.amountMinor ?? 0)) {
        fail("Another refund is pending or requires reconciliation");
      }
      await enqueueCj({ kind: "refund", key: returnId, payload: { returnId } }, session);
    }
    item.status = approve ? "REFUND_PENDING" : "REJECTED";
    item.reviewNote = reviewNote;
    item.reviewedBy = new Types.ObjectId(objectId(staffId));
    item.reviewedAt = new Date();
    await order.save({ session });
    return describe(order, item);
  }, durable);
}

export async function refundCjReturn(returnId: string) {
  const order = await Order.findOne({
    cjCompanyId: cjCompanyId(), "cjReturns._id": objectId(returnId),
  }).select("+cjReturns");
  const item = order?.cjReturns?.find(row => String(row._id) === returnId);
  if (!order || !item) fail("Return not found", 404);
  if (item.status === "REFUNDED") return;
  requireCjPayment(order.cjCompanyId);
  if (item.status !== "REFUND_PENDING" || !item.reviewedBy || !item.reviewedAt ||
      amountFor(order, item, item.createdAt) !== item.refundMinor || !order.amountMinor || !order.paymentIntentId ||
      !["PAID", "PARTIALLY_REFUNDED", "REFUNDED"].includes(order.paymentStatus)) fail("Refund is not approved");
  const prior = previous(order);
  const settled = prior.reduce((sum, row) => sum + row.amount, 0);
  const total = settled + item.refundMinor;
  if (total > order.amountMinor || ![settled, total].includes(order.refundedAmountMinor)) fail("Unrelated refund detected");
  const command: RefundCommand = {
    orderId: String(order._id), reference: returnId, provider: "STRIPE", intent: order.paymentIntentId,
    currency: order.currency, paidMinor: order.amountMinor, amount: item.refundMinor, startedAt: item.reviewedAt,
    refundId: item.refundId ?? undefined, allowCreate: order.refundedAmountMinor === settled,
  };
  const result = await refundStripe(command, prior);
  if (!result.succeeded) {
    await Order.updateOne({
      _id: order._id, cjReturns: { $elemMatch: { _id: item._id, status: "REFUND_PENDING" } },
    }, { $set: { "cjReturns.$.refundId": result.id } });
    if (Date.now() - item.reviewedAt.getTime() >= 24 * 60 * 60 * 1000) fail("Review pending Stripe refund");
    throw new DeferCjTask(60_000);
  }
  await recordCjRefund(command, result.id, total);
}
