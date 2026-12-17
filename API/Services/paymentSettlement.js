"use strict";
const mongoose = require("mongoose");
const CustomError = require("../Utilities/CustomError");
const { objectId } = require("../Security/access");
const Order = require("../Model/orderModel");
const Cart = require("../Model/cartModel");
const Transaction = require("../Model/transactionModel");
const PaymentEvent = require("../Model/paymentEventModel");
const ReceiptOutbox = require("../Model/receiptOutboxModel");
const Notification = require("../Model/notificationModel");
const { commitInventory, releaseInventory } = require("./inventory");
const SUPPORTED_EVENTS = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed", "checkout.session.expired", "charge.refunded",
  "charge.dispute.created", "payment_intent.amount_capturable_updated"]);

async function capture(order, session, intent, gateway, live) {
  if (typeof intent !== "string" || !intent) throw new CustomError("Missing payment intent", 400);
  if (order.paymentIntentId && order.paymentIntentId !== intent) throw new CustomError("Payment intent mismatch", 409);
  if (["PAID", "REFUNDED", "PARTIALLY_REFUNDED"].includes(order.paymentStatus)) return;
  const scale = order.bgOrderId ? require("../Gulf-build/pricing").scaleFor(order.currency) : 100;
  order.paymentLive = live;
  await commitInventory(order, session);
  const transaction = await Transaction.findOneAndUpdate({ order: order._id }, { $setOnInsert: {
    order: order._id, user: order.customer, transactionAmount: order.amountMinor / scale,
    amountMinor: order.amountMinor, currency: order.currency,
    transactionStatus: "SUCCESSFUL", paymentGateway: gateway, transactionId: intent,
  } }, { session, returnDocument: "after", upsert: true, runValidators: true });
  order.paymentStatus = "PAID";
  order.paymentIntentId = intent;
  order.transaction = transaction._id;
  // Payment completion never asserts physical shipment.
  await order.save({ session });
  if (Number.isSafeInteger(order.cartVersion)) await Cart.deleteOne({ _id: order.cart, userId: order.customer, __v: order.cartVersion }, { session });
  await ReceiptOutbox.updateOne({ _id: String(order._id) }, { $setOnInsert: { order: order._id, status: "pending", attempts: 0, nextAttemptAt: new Date() } }, { session, upsert: true });
  await Notification.create([{ message: `Payment received for order ${order._id}.`, isNotified: true }], { session });
}

async function reverse(order, session, amount, confirmation) {
  if (!order.paymentIntentId || !Number.isSafeInteger(amount) || amount <= 0 || amount > order.amountMinor) {
    throw new CustomError("Invalid refund amount", 400);
  }
  order.refundedAmountMinor = Math.max(order.refundedAmountMinor || 0, amount);
  order.paymentStatus = order.refundedAmountMinor === order.amountMinor ? "REFUNDED" : "PARTIALLY_REFUNDED";
  await Transaction.updateOne({ order: order._id }, { $set: { transactionStatus: order.paymentStatus } }, { session, runValidators: true });
  await order.save({ session });
  if (order.bgOrderId) await require("../Gulf-build/returns").settleReturn(order, session, confirmation);
}

async function failCheckout(order, session, reason) {
  if (order.paymentStatus !== "PENDING") return;
  await releaseInventory(order, session, reason);
  order.paymentStatus = "FAILED";
  if (order.orderStatus === "PENDING") order.orderStatus = "CANCELED";
  await order.save({ session });
}

// Both verified gateways write their event, stock, accounting and outbox atomically.
async function once(id, type, work) {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(async () => {
      if (await PaymentEvent.findById(id).session(session)) return { duplicate: true };
      const order = await work(session);
      await PaymentEvent.create([{ _id: id, type, order: order._id }], { session });
      return { processed: true };
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
  } catch (error) {
    if (error.code === 11000 && await PaymentEvent.exists({ _id: id })) return { duplicate: true };
    throw error;
  } finally { await session.endSession(); }
}

function match(order, amount, currency) {
  if (!order) throw new CustomError("Payment reconciliation pending", 503);
  if (!Number.isSafeInteger(order.amountMinor) || order.amountMinor < 50 || amount !== order.amountMinor || currency !== order.currency) {
    throw new CustomError("Payment amount/currency mismatch", 400);
  }
}

async function applyTapEvent(event) {
  const { state, chargeId, id, orderId, amountMinor, currency } = event;
  if (!["CAPTURED", "AUTHORIZED", "FAILED", "REFUNDED"].includes(state) || !/^chg_[a-zA-Z0-9_]+$/.test(chargeId) ||
      id !== "tap_" + (state === "REFUNDED" ? event.refundId : chargeId) + "_" + state || process.env.STRIPE_MODE === "live") {
    throw new CustomError("Invalid Tap event", 400);
  }
  return once(id, "tap." + state, async session => {
    const order = await Order.findOne({ _id: objectId(orderId), paymentProvider: "TAP", bgOrderId: { $exists: true } }).session(session);
    match(order, amountMinor, currency);
    if (!order.checkoutCreateStartedAt || (order.checkoutSessionId && order.checkoutSessionId !== chargeId)) {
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

async function stripeAdjustment(event, payload, session) {
  const intent = typeof payload.payment_intent === "string" ? payload.payment_intent : payload.payment_intent?.id;
  if (!intent) throw new CustomError("Missing payment reference", 400);
  const order = await Order.findOne({ paymentIntentId: intent, paymentProvider: { $ne: "TAP" } }).session(session);
  if (event.type === "charge.dispute.created") {
    if (!order) throw new CustomError("Awaiting capture", 503);
    if (!Number.isSafeInteger(payload.amount) || payload.amount <= 0 || payload.amount > order.amountMinor ||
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

async function applyPaymentEvent(event) {
  if (!SUPPORTED_EVENTS.has(event?.type)) return { ignored: true };
  if (typeof event.id !== "string" || !/^evt_[A-Za-z0-9_]+$/.test(event.id) || !event.data?.object) throw new CustomError("Invalid payment event", 400);
  if (event.livemode !== (process.env.STRIPE_MODE === "live")) throw new CustomError("Payment mode mismatch", 400);
  const payload = event.data.object;
  return once(event.id, event.type, async session => {
    if (event.type.startsWith("charge.")) return stripeAdjustment(event, payload, session);
    const order = await Order.findById(objectId(payload.metadata?.orderId, "Order")).session(session);
    const authorized = event.type === "payment_intent.amount_capturable_updated";
    match(order, authorized ? payload.amount : payload.amount_total, payload.currency);
    if (order.bgOrderId && order.checkoutLive !== event.livemode) throw new CustomError("Checkout mode mismatch", 409);
    if (!order.checkoutSessionId) throw new CustomError("Payment reconciliation pending", 503);
    if (order.paymentProvider === "TAP" || String(payload.metadata?.customerId) !== String(order.customer)) {
      throw new CustomError("Payment owner mismatch", 400);
    }
    if (authorized) {
      if (payload.amount_capturable !== order.amountMinor || payload.status !== "requires_capture" || !/^pi_[a-zA-Z0-9_]+$/.test(payload.id)) {
        throw new CustomError("Invalid authorization", 400);
      }
      if (order.paymentStatus === "PENDING") {
        order.authorizedAt = new Date();
        order.authorizedIntent = payload.id;
        await order.save({ session });
      }
      return order;
    }
    if (payload.id !== order.checkoutSessionId) throw new CustomError("Payment does not match checkout", 400);
    const success = event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded";
    if (success && payload.payment_status === "paid") {
      const intent = typeof payload.payment_intent === "string" ? payload.payment_intent : payload.payment_intent?.id;
      if (order.authorizedIntent && order.authorizedIntent !== intent) throw new CustomError("Authorization mismatch", 409);
      await capture(order, session, intent, "Stripe", event.livemode);
    } else if (!success && order.paymentStatus === "PENDING") {
      if (payload.payment_status === "paid") throw new CustomError("A paid checkout cannot release inventory", 409);
      await failCheckout(order, session, event.type);
    }
    return order;
  });
}

module.exports = { applyPaymentEvent, applyTapEvent, SUPPORTED_EVENTS };
