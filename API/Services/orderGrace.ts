import { connection, Types, type ClientSession } from "mongoose";
import Order = require("../Model/orderModel");
import CustomError = require("../Utilities/CustomError");
import { digest } from "../Gulf/pricing";
import { objectId, requireCustomer, type Identity } from "../Security/access";
import { paymentPolicy } from "../Security/paymentPolicy";
import { invoiceIssuer } from "../Utilities/purchaseFields";
import { priceCart } from "./catalogPricing";
import { checkoutLine, checkoutUrls, reservationDetails, shippingAddress } from "./checkout";
import { ensureCheckoutSession, type CheckoutClient } from "./checkoutSession";
import { eligibleForGrace } from "./gracePolicy";
import { reserveInventory } from "./inventory";
import { getStripe } from "./stripeClient";
import { cardAmountMinor, MINIMUM_CARD_MINOR } from "./wallet";

type Purchase = InstanceType<typeof Order>;
type Target = { _id: string; customer: string };
export type AddOrderItem = {
  orderId: string; productId: string; quantity: number; expectedUnitMinor: number;
  size?: string | null; color?: string | null; locale?: string | null; requestKey: string;
};

function target(orderId: unknown, context: Identity): Target {
  return { customer: requireCustomer(context), _id: objectId(orderId, "Order") };
}

function requirePayments() {
  const policy = paymentPolicy();
  if (!policy.enabled) throw new CustomError("Payments unavailable", 503);
  return policy.mode === "live";
}

function unavailable() {
  return new CustomError("The order is no longer available for editing", 409);
}

// This write serializes a supplemental reservation with address edits, refunds
// and fulfillment. The signed payment total on the original order never changes.
async function lockEditable(owner: Target, session: ClientSession) {
  const order = await Order.findOneAndUpdate({
    ...owner, editUntil: { $gt: new Date() }, orderStatus: "PENDING", paymentStatus: "PAID",
    inventoryStatus: "COMMITTED", cancellationRequestedAt: { $exists: false }, disputedAt: { $exists: false },
    trackingNumber: { $exists: false }, dispatchStatus: { $exists: false },
    shippedAt: { $exists: false }, deliveredAt: { $exists: false }, canceledAt: { $exists: false },
  }, { $inc: { __v: 1 } }, { session, returnDocument: "after" });
  if (!order || !eligibleForGrace(order)) throw unavailable();
  return order;
}

function resetDelivery(order: Purchase) {
  // Previously offered slots belong to the old destination. Invalidate any
  // open scheduling form in the same transaction as the customer change.
  order.set("deliveryWindows", undefined);
  order.deliveryRevision = (order.deliveryRevision ?? 0) + 1;
}

export async function editOrderAddress(orderId: unknown, address: unknown, context: Identity) {
  const owner = target(orderId, context);
  const validated = shippingAddress(address);
  return connection.transaction(async session => {
    const order = await lockEditable(owner, session);
    order.set("shippingAddress", validated);
    resetDelivery(order);
    return order.save({ session });
  });
}

export async function cancelPaidOrder(orderId: unknown, context: Identity) {
  const owner = target(orderId, context);
  const live = requirePayments();
  return connection.transaction(async session => {
    const accepted = await Order.findOne({ ...owner, cancellationRequestedAt: { $exists: true } }).session(session);
    if (accepted) return accepted;
    const order = await lockEditable(owner, session);
    if (order.paymentLive !== live || !order.paymentIntentId || order.refundedAmountMinor) throw unavailable();
    cardAmountMinor(order);
    // Persist the cancellation and block shipment before any external call.
    // The local reconciliation worker sends the refund after commit.
    order.cancellationRequestedAt = order.cancellationRetryAt = new Date();
    resetDelivery(order);
    return order.save({ session });
  }, { writeConcern: { w: "majority" } });
}

async function reserveAddition(owner: Target, input: AddOrderItem, live: boolean) {
  const { requestKey, quantity, color, size, expectedUnitMinor } = input;
  if (!/^[\w-]{16,100}$/.test(requestKey)) throw new CustomError("Invalid request key", 400);
  const line = { ProductID: objectId(input.productId, "Product"), quantity, color, size };
  const urls = checkoutUrls(input.locale || "en");
  const checkoutKey = digest(["addition", owner, requestKey]);
  const checkoutRequestKey = digest([line, expectedUnitMinor, urls]);
  const activeCartKey = "addition:" + owner._id;
  try {
    return await connection.transaction(async session => {
      const existing = await Order.findOne({ checkoutKey }).session(session);
      if (existing) {
        if (existing.checkoutRequestKey !== checkoutRequestKey) throw new CustomError("Request key already used", 409);
        return existing;
      }
      const parent = await lockEditable(owner, session);
      if (parent.parentOrder || parent.paymentLive !== live || !parent.checkoutEmail) throw unavailable();
      const priced = await priceCart([line], { session, includePurchaseFields: true });
      const [item] = priced.products;
      if (item.cjVid || item.productType !== "PHYSICAL" || item.unitAmountMinor !== expectedUnitMinor || priced.amountMinor < MINIMUM_CARD_MINOR) {
        throw new CustomError("Item or price changed. Refresh your selection.", 409);
      }
      const id = new Types.ObjectId();
      const [addition] = await Order.create([{
        _id: id, checkoutKey, checkoutRequestKey, activeCartKey,
        parentOrder: parent._id, customer: parent.customer, checkoutEmail: parent.checkoutEmail,
        recipientFirst: parent.recipientFirst, recipientLast: parent.recipientLast,
        shippingAddress: parent.shippingAddress, currency: parent.currency, checkoutLive: live,
        amountMinor: priced.amountMinor, finalTotal: priced.totalAmount,
        invoiceIssuer: invoiceIssuer(), products: [checkoutLine(item)],
        ...reservationDetails(urls, id, new Date()),
      }], { session });
      await reserveInventory(addition, session);
      return addition;
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === 11000)) throw error;
    const existing = await Order.findOne({ checkoutKey, checkoutRequestKey });
    if (!existing) throw new CustomError("Review your pending addition before starting another", 409);
    return existing;
  }
}

async function redirect(order: Purchase, stripe: CheckoutClient, live: boolean) {
  const id = String(order._id);
  if (order.checkoutLive !== live) throw unavailable();
  if (order.paymentStatus === "PAID") return { order: id, paymentIntentClientSecret: null };
  if (order.paymentStatus !== "PENDING" || order.inventoryStatus !== "RESERVED" ||
      !order.checkoutExpiresAt || order.checkoutExpiresAt <= new Date()) throw unavailable();
  if (order.checkoutUrl) return { order: id, paymentIntentClientSecret: order.checkoutUrl };
  const checkout = await ensureCheckoutSession(order, stripe);
  if (checkout.status !== "open") throw unavailable();
  return { order: id, paymentIntentClientSecret: checkout.url };
}

export async function addOrderItem(input: AddOrderItem, context: Identity, client?: CheckoutClient) {
  const owner = target(input.orderId, context);
  const live = requirePayments();
  const stripe = client ?? getStripe();
  return redirect(await reserveAddition(owner, input, live), stripe, live);
}
