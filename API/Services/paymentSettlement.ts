import { z } from "zod";
import { enqueueCj } from "../Cj/tasks";
import { scaleFor } from "../Gulf/pricing";
import { tapEvent, type TapEvent } from "../Gulf/tap/contracts";
import type { ClientSession } from "mongoose";
import mongoose = require("mongoose");
import CustomError = require("../Utilities/CustomError");
import { objectId } from "../Security/access";
import Order = require("../Model/orderModel");
import Cart = require("../Model/cartModel");
import Transaction = require("../Model/transactionModel");
import PaymentEvent = require("../Model/paymentEventModel");
import ReceiptOutbox = require("../Model/receiptOutboxModel");
import Notification = require("../Model/notificationModel");
import { commitInventory, releaseInventory } from "./inventory";
import { cardAmountMinor, settleWallet } from "./wallet";
import { eligibleForGrace, finalizeCancellation, graceDeadline } from "./gracePolicy";
import type { RefundCommand } from "./stripeReturn";
const SUPPORTED_EVENTS = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed", "checkout.session.expired", "charge.refunded",
  "charge.dispute.created", "payment_intent.amount_capturable_updated"]);

type Purchase = InstanceType<typeof Order>;
type Priced = Purchase & { amountMinor: number };
type Settlement = { processed?: true; duplicate?: true; ignored?: true };

const stripeIntent = z.string().regex(/^pi_[A-Za-z0-9_]+$/);
const stripePayload = z.object({
  id: z.string().optional(), currency: z.string(),
  amount: z.int().nullish(), amount_total: z.int().nullish(),
  amount_capturable: z.int().nullish(), amount_refunded: z.int().nullish(),
  status: z.string().nullish(), payment_status: z.string().nullish(),
  metadata: z.object({ orderId: z.string().optional(), customerId: z.string().optional() }).nullish(),
  payment_intent: z.union([stripeIntent, z.object({ id: stripeIntent })]).nullish()
    .transform(intent => typeof intent === "string" ? intent : intent?.id),
});
const stripeEvent = z.object({
  id: z.string().regex(/^evt_[A-Za-z0-9_]+$/), type: z.string(), livemode: z.boolean(),
  data: z.object({ object: stripePayload }),
});

async function capture(order: Priced, session: ClientSession, intent: string | undefined, gateway: "Stripe" | "Tap", live: boolean) {
  if (typeof intent !== "string" || !intent) throw new CustomError("Missing payment intent", 400);
  if (order.paymentIntentId && order.paymentIntentId !== intent) throw new CustomError("Payment intent mismatch", 409);
  if (["PAID", "REFUNDED", "PARTIALLY_REFUNDED"].includes(order.paymentStatus)) return;
  const scale = scaleFor(order.currency);
  order.paymentLive = live;
  await commitInventory(order, session);
  await settleWallet(order, session, "CAPTURED");
  const transaction = await Transaction.findOneAndUpdate({ order: order._id }, { $setOnInsert: {
    order: order._id, user: order.customer, transactionAmount: order.amountMinor / scale,
    amountMinor: order.amountMinor, walletMinor: order.walletMinor, currency: order.currency,
    transactionStatus: "SUCCESSFUL", paymentGateway: gateway, transactionId: intent,
  } }, { session, returnDocument: "after", upsert: true, runValidators: true });
  order.paymentStatus = "PAID";
  order.paymentIntentId = intent;
  order.transaction = transaction._id;
  if (eligibleForGrace(order)) order.editUntil = graceDeadline();
  // Payment completion never asserts physical shipment.
  await order.save({ session });
  if (order.cjCompanyId) {
    // Durable dispatch and the verified payment commit together, even if Redis
    // or CJ is temporarily unavailable. Never call either inside the transaction.
    if (live || order.checkoutLive !== false || gateway !== "Stripe" || order.paymentProvider !== "STRIPE") {
      throw new CustomError("CJ requires a Stripe test payment", 409);
    }
    const orderId = String(order._id);
    await enqueueCj({ kind: "fulfill", key: orderId, payload: { orderId } }, session, String(order.cjCompanyId));
  }
  if (Number.isSafeInteger(order.cartVersion)) {
    const snapshot = { _id: order.cart, userId: order.customer, __v: order.cartVersion };
    const removed = await Cart.deleteOne({ ...snapshot, "savedProducts.0": { $exists: false } }, { session });
    if (!removed.deletedCount) {
      // Preserve the saved list and never clear a cart edited after this snapshot.
      await Cart.updateOne(snapshot, { $set: { products: [], totalAmount: 0 }, $inc: { __v: 1 } }, { session });
    }
  }
  await ReceiptOutbox.updateOne({ _id: String(order._id) }, { $setOnInsert: { order: order._id, status: "pending", attempts: 0, nextAttemptAt: new Date() } }, { session, upsert: true });
  await Notification.create([{ message: `Payment received for order ${order._id}.`, isNotified: true }], { session });
}

async function reverse(order: Priced, session: ClientSession, amount: number | null | undefined, confirmation?: TapEvent) {
  const charged = cardAmountMinor(order);
  if (!order.paymentIntentId || amount == null || !Number.isSafeInteger(amount) || amount <= 0 || amount > charged) {
    throw new CustomError("Invalid refund amount", 400);
  }
  // Stripe reports the cumulative card refund. A partial return consumes card
  // funds first; the last cent of the card refund releases the wallet portion.
  if (amount === charged) await settleWallet(order, session, "REFUNDED");
  order.refundedAmountMinor = Math.max(order.refundedAmountMinor || 0, amount === charged ? order.amountMinor : amount);
  order.paymentStatus = order.refundedAmountMinor === order.amountMinor ? "REFUNDED" : "PARTIALLY_REFUNDED";
  if (order.paymentStatus === "REFUNDED" && order.cancellationRequestedAt) await finalizeCancellation(order, session);
  await Transaction.updateOne({ order: order._id }, { $set: { transactionStatus: order.paymentStatus } }, { session, runValidators: true });
  await order.save({ session });
  if (order.bgOrderId) {
    if (!order.paymentProvider) throw new CustomError("Missing payment provider", 409);
    const returns: typeof import("../Gulf/returns") = require("../Gulf/returns");
    await returns.settleReturn({
      _id: order._id, paymentProvider: order.paymentProvider, paymentStatus: order.paymentStatus,
      disputedAt: order.disputedAt ?? undefined, refundedAmountMinor: order.refundedAmountMinor,
    }, session, confirmation);
  }
}

// Only called with the authenticated, matched, successful Stripe receipt.
// The cumulative charge webhook may arrive either before or after this write.
export async function recordCjRefund(command: RefundCommand, refundId: string, total: number) {
  return once("evt_cj_" + refundId, "cj.refund.succeeded", async session => {
    const order = await Order.findOne({
      _id: command.orderId, paymentLive: false, checkoutLive: false, paymentProvider: "STRIPE", cjCompanyId: { $exists: true },
    }).select("+cjReturns").session(session);
    match(order, command.paidMinor, command.currency);
    const item = order.cjReturns?.find(row => String(row._id) === command.reference);
    if (!item || item.status !== "REFUND_PENDING" || order.disputedAt || order.walletMinor ||
        item.refundMinor !== command.amount || order.paymentIntentId !== command.intent ||
        (item.refundId && item.refundId !== refundId) ||
        ![total - item.refundMinor, total].includes(order.refundedAmountMinor)) {
      throw new CustomError("CJ refund requires reconciliation", 409);
    }
    item.refundId = refundId;
    item.status = "REFUNDED";
    item.refundedAt = new Date();
    await reverse(order, session, total);
    return order;
  });
}

async function failCheckout(order: Purchase, session: ClientSession, reason: string) {
  if (order.paymentStatus !== "PENDING") return;
  await releaseInventory(order, session, reason);
  await settleWallet(order, session, "RELEASED");
  order.paymentStatus = "FAILED";
  if (order.orderStatus === "PENDING") order.orderStatus = "CANCELED";
  await order.save({ session });
}

// Both verified gateways write their event, stock, accounting and outbox atomically.
async function once(id: string, type: string, work: (session: ClientSession) => Promise<Purchase>): Promise<Settlement> {
  try {
    return await mongoose.connection.transaction<Settlement>(async session => {
      if (await PaymentEvent.exists({ _id: id }).session(session)) return { duplicate: true };
      const order = await work(session);
      await PaymentEvent.create([{ _id: id, type, order: order._id }], { session });
      return { processed: true };
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === 11000 && await PaymentEvent.exists({ _id: id })) return { duplicate: true };
    throw error;
  }
}

function match(order: Purchase | null, amount: number | null | undefined, currency: string): asserts order is Priced {
  if (!order) throw new CustomError("Payment reconciliation pending", 503);
  if (amount !== cardAmountMinor(order) || currency !== order.currency) {
    throw new CustomError("Payment amount/currency mismatch", 400);
  }
}

async function applyTapEvent(input: unknown) {
  const result = tapEvent.safeParse(input);
  if (!result.success || process.env.STRIPE_MODE === "live") throw new CustomError("Invalid Tap event", 400);
  const event = result.data;
  const { state, chargeId, id, orderId, amountMinor, currency } = event;
  if (id !== "tap_" + (state === "REFUNDED" ? event.refundId : chargeId) + "_" + state) {
    throw new CustomError("Invalid Tap event", 400);
  }
  return once(id, "tap." + state, async session => {
    const order = await Order.findOne({ _id: objectId(orderId), paymentProvider: "TAP", bgOrderId: { $exists: true } }).session(session);
    match(order, amountMinor, currency);
    if (order.checkoutLive || order.paymentLive || !order.checkoutCreateStartedAt ||
        (order.checkoutSessionId && order.checkoutSessionId !== chargeId)) {
      throw new CustomError("Tap checkout mismatch", 409);
    }
    // A verified, re-fetched Tap callback can arrive before creation returns.
    order.checkoutSessionId = chargeId;
    if (state === "CAPTURED") await capture(order, session, chargeId, "Tap", false);
    if (state === "FAILED") await failCheckout(order, session, "tap.failed");
    if (state === "AUTHORIZED" && order.paymentStatus === "PENDING") {
      order.authorizedAt = new Date();
      await order.save({ session });
    }
    if (state === "REFUNDED") {
      if (order.paymentIntentId !== chargeId) throw new CustomError("Tap refund reference mismatch", 409);
      await reverse(order, session, event.refundMinor, event);
    }
    return order;
  });
}

async function stripeAdjustment(event: z.infer<typeof stripeEvent>, session: ClientSession) {
  const payload = event.data.object;
  const intent = payload.payment_intent;
  if (!intent) throw new CustomError("Missing payment reference", 400);
  const order = await Order.findOne({ paymentIntentId: intent, paymentProvider: { $ne: "TAP" } }).session(session);
  if (order && (order.paymentLive !== event.livemode || (order.checkoutLive != null && order.checkoutLive !== event.livemode))) {
    throw new CustomError("Original payment mode mismatch", 409);
  }
  if (event.type === "charge.dispute.created") {
    if (!order) throw new CustomError("Awaiting capture", 503);
    if (payload.amount == null || !Number.isSafeInteger(payload.amount) || payload.amount <= 0 || payload.amount > cardAmountMinor(order) ||
        order.currency !== payload.currency) throw new CustomError("Invalid dispute", 400);
    order.disputedAt ??= new Date();
    await Transaction.updateOne({ order: order._id }, { $set: { disputedAt: order.disputedAt } }, { session });
    await order.save({ session });
  } else {
    match(order, payload.amount, payload.currency);
    await reverse(order, session, payload.amount_refunded);
  }
  return order;
}

async function applyPaymentEvent(input: unknown): Promise<Settlement> {
  if (!input || typeof input !== "object" || !("type" in input) ||
    typeof input.type !== "string" || !SUPPORTED_EVENTS.has(input.type)) return { ignored: true };
  const result = stripeEvent.safeParse(input);
  if (!result.success) throw new CustomError("Invalid payment event", 400);
  const event = result.data;
  if (event.livemode !== (process.env.STRIPE_MODE === "live")) throw new CustomError("Payment mode mismatch", 400);
  const payload = event.data.object;
  return once(event.id, event.type, async session => {
    if (event.type.startsWith("charge.")) return stripeAdjustment(event, session);
    const order = await Order.findById(objectId(payload.metadata?.orderId, "Order")).session(session);
    const authorized = event.type === "payment_intent.amount_capturable_updated";
    match(order, authorized ? payload.amount : payload.amount_total, payload.currency);
    if ((order.bgOrderId || order.cjCompanyId) && order.checkoutLive !== event.livemode) throw new CustomError("Checkout mode mismatch", 409);
    if (!order.checkoutSessionId) throw new CustomError("Payment reconciliation pending", 503);
    if (order.paymentProvider === "TAP" || String(payload.metadata?.customerId) !== String(order.customer)) {
      throw new CustomError("Payment owner mismatch", 400);
    }
    const intent = authorized ? payload.id : payload.payment_intent;
    if (order.authorizedIntent && order.authorizedIntent !== intent) throw new CustomError("Authorization mismatch", 409);
    if (authorized) {
      if (payload.amount_capturable !== cardAmountMinor(order) || payload.status !== "requires_capture" || !stripeIntent.safeParse(intent).success) {
        throw new CustomError("Invalid authorization", 400);
      }
      if (order.paymentIntentId && order.paymentIntentId !== intent) throw new CustomError("Payment intent mismatch", 409);
      if (order.paymentStatus === "PENDING") {
        order.authorizedAt ??= new Date();
        order.authorizedIntent = payload.id;
        await order.save({ session });
      }
      return order;
    }
    if (payload.id !== order.checkoutSessionId) throw new CustomError("Payment does not match checkout", 400);
    const success = event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded";
    if (success && payload.payment_status === "paid") {
      await capture(order, session, intent, "Stripe", event.livemode);
    } else if (!success && order.paymentStatus === "PENDING") {
      if (payload.payment_status === "paid") throw new CustomError("A paid checkout cannot release inventory", 409);
      await failCheckout(order, session, event.type);
    }
    return order;
  });
}

export { applyPaymentEvent, applyTapEvent, SUPPORTED_EVENTS };
