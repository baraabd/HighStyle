import type { ClientSession } from "mongoose";
import type Order = require("../Model/orderModel");
import Product = require("../Model/physicalProductModel");
import Notification = require("../Model/notificationModel");
import CustomError = require("../Utilities/CustomError");
import { physicalQuantities } from "./inventory";

type Purchase = InstanceType<typeof Order>;

export function graceDeadline(now = Date.now()) {
  return new Date(now + 20 * 60_000);
}

type Fulfillment = Pick<Purchase, "orderStatus"> & Partial<Pick<Purchase, "editUntil" | "cancellationRequestedAt">>;

export function fulfillmentOnHold(order: Fulfillment, now: Date) {
  return order.orderStatus === "PENDING" &&
    (Boolean(order.cancellationRequestedAt) || (order.editUntil != null && order.editUntil > now));
}

// Supplier dispatch and digital fulfillment have independent, potentially immediate lifecycles.
export function eligibleForGrace(order: Purchase) {
  return !order.exchange && !order.bgOrderId && !order.cjCompanyId && order.paymentProvider !== "TAP" && order.currency === "usd" &&
    order.products.length > 0 && order.products.every(item => item.productType === "PHYSICAL");
}

// Only a verified full refund of an unshipped customer cancellation restores stock.
// The caller saves the order in the same transaction as the payment event and wallet reversal.
export async function finalizeCancellation(order: Purchase, session: ClientSession) {
  if (!session.inTransaction()) throw new Error("Cancellation requires a transaction");
  if (order.orderStatus === "CANCELED" && order.inventoryStatus === "RELEASED") return;
  if (!eligibleForGrace(order) || !order.cancellationRequestedAt || order.paymentStatus !== "REFUNDED" ||
      order.orderStatus !== "PENDING" || order.inventoryStatus !== "COMMITTED") {
    throw new CustomError("Cancellation requires reconciliation", 409);
  }
  for (const [id, quantity] of physicalQuantities(order.products)) {
    const restored = await Product.updateOne({ _id: id, bgProductId: { $exists: false } },
      { $inc: { stockQuantity: quantity, __v: 1 } }, { session });
    // A retired catalog item can disappear after capture. Do not lose the
    // customer's verified refund or silently create a replacement SKU.
    if (restored.modifiedCount !== 1) {
      await Notification.create([{
        message: `Reconcile ${quantity} returned units of retired product ${id} for order ${order._id}.`,
        isNotified: true,
      }], { session });
    }
  }
  order.inventoryStatus = "RELEASED";
  order.inventoryReleaseReason = "grace_period_refund";
  order.inventoryReleasedAt = new Date();
  order.orderStatus = "CANCELED";
  order.canceledAt = order.inventoryReleasedAt;
  order.cancellationRetryAt = undefined;
}
