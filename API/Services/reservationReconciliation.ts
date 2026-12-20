import mongoose = require("mongoose");
import Order = require("../Model/orderModel");
import CustomError = require("../Utilities/CustomError");
import { requireCustomer, requireOwnership, objectId, type Identity } from "../Security/access";
import { resolveCheckoutSession, assertCheckoutSession, type CheckoutClient, type CheckoutSnapshot } from "./checkoutSession";
import { releaseInventory } from "./inventory";
import { applyPaymentEvent } from "./paymentSettlement";
import { settleWallet } from "./wallet";

import { getStripe } from "./stripeClient";

type PendingOrder = InstanceType<typeof Order>;

async function releaseUncreatedCheckout(orderId: mongoose.Types.ObjectId, now: Date) {
  await mongoose.connection.transaction(async session => {
    const order = await Order.findById(orderId).session(session);
    if (!order || order.inventoryStatus !== "RESERVED" || order.paymentStatus !== "PENDING" || order.checkoutSessionId) return;
    // All requests use the same immutable expires_at. Stripe cannot create a
    // session after this time, even if an earlier network request was delayed.
    if (!order.checkoutExpiresAt || order.checkoutExpiresAt.getTime() + 120000 > now.getTime()) return;
    await releaseInventory(order, session, "provider_confirmed_no_session_after_expiry");
    await settleWallet(order, session, "RELEASED");
    order.paymentStatus = "FAILED";
    order.orderStatus = "CANCELED";
    await order.save({ session });
  }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
}

async function applyProviderSnapshot(checkout: CheckoutSnapshot) {
  const paid = checkout.status === "complete" && checkout.payment_status === "paid";
  const expired = checkout.status === "expired" && checkout.payment_status !== "paid";
  if (!paid && !expired) return false;
  // This internal event is derived from an authenticated Stripe API response.
  // Its deterministic ID shares the same transactional idempotency ledger.
  await applyPaymentEvent({
    id: `evt_reconcile_${paid ? "paid" : "expired"}_${checkout.id}`,
    type: paid ? "checkout.session.completed" : "checkout.session.expired",
    livemode: checkout.livemode,
    data: { object: checkout },
  });
  return true;
}

async function reconcileCheckout(order: PendingOrder, stripeClient?: CheckoutClient | null,
  { cancel = false, now = new Date() } = {}) {
  if (order.inventoryStatus !== "RESERVED" || order.paymentStatus !== "PENDING") return;
  if (order.paymentProvider === "TAP") {
    const gulf: typeof import("../Gulf") = require("../Gulf");
    const { checkout: gulfCheckout } = await gulf.services();
    await gulfCheckout.reconcileTap(order, cancel);
    return;
  }
  const stripe = stripeClient ?? getStripe();
  const checkout = await resolveCheckoutSession(order, stripe, now);
  // Only release an expired unlinked hold after an exhaustive authenticated list found no match.
  if (!checkout) return releaseUncreatedCheckout(order._id, now);
  if (await applyProviderSnapshot(checkout)) return;
  if (checkout.status === "open" && (cancel || (order.reservationExpiresAt && order.reservationExpiresAt <= now))) {
    const { sessions } = stripe.checkout;
    if (!sessions.expire || !sessions.retrieve) throw new CustomError("Payment reconciliation is unavailable", 503);
    let response: unknown;
    try { response = await sessions.expire(checkout.id); }
    catch {
      // Expiry may lose a race to a completed payment. Retrieve the authoritative state.
      response = await sessions.retrieve(checkout.id);
    }
    const current = assertCheckoutSession(order, response);
    if (current.id !== checkout.id) throw new CustomError("Payment provider returned a different checkout", 502);
    await applyProviderSnapshot(current);
  }
}

async function cancelCheckout(orderId: unknown, context: Identity, stripeClient?: CheckoutClient) {
  const customerId = requireCustomer(context);
  const order = await Order.findById(objectId(orderId, "Order"));
  if (!order) throw new CustomError("Order not found", 404);
  requireOwnership(order.customer, customerId);
  if (order.inventoryStatus === "RELEASED") return order;
  if (order.paymentStatus !== "PENDING") throw new CustomError("A paid order cannot be canceled from checkout", 409);
  await reconcileCheckout(order, stripeClient, { cancel: true });
  const current = await Order.findById(order._id);
  if (!current) throw new CustomError("Order not found", 404);
  if (current.inventoryStatus === "RESERVED") throw new CustomError("The payment provider is still processing this checkout. Your stock remains reserved; please retry.", 409);
  if (current.paymentStatus !== "FAILED") throw new CustomError("Payment completed before cancellation. Please review your order.", 409);
  return current;
}

type Batch = { stripeClient?: CheckoutClient; now?: Date; limit?: number };
async function reconcileReservations({ stripeClient, now = new Date(), limit = 25 }: Batch = {}) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error("Invalid reservation reconciliation batch size");
  const orders = await Order.find({ inventoryStatus: "RESERVED", paymentStatus: "PENDING", reservationCheckAfter: { $lte: now } })
    .sort({ reservationCheckAfter: 1 }).limit(limit);
  const result = { checked: orders.length, failed: 0 };
  for (const order of orders) {
    let failed = false;
    try { await reconcileCheckout(order, stripeClient, { now }); }
    catch {
      result.failed++;
      failed = true;
    }
    // Never persist provider exceptions, which may contain request data.
    await Order.updateOne({ _id: order._id, inventoryStatus: "RESERVED" }, {
      $set: { reservationCheckedAt: now, reservationCheckAfter: new Date(now.getTime() + 60_000),
        ...(failed ? { reservationError: "PROVIDER_RECONCILIATION_PENDING" } : {}) },
      ...(!failed ? { $unset: { reservationError: 1 } } : {}),
    });
  }
  return result;
}

export { cancelCheckout, reconcileCheckout, reconcileReservations };
