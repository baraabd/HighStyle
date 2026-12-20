import { z } from "zod";
import Order = require("../Model/orderModel");
import CustomError = require("../Utilities/CustomError");
import { paymentPolicy } from "../Security/paymentPolicy";
import { getStripe } from "./stripeClient";
import { applyPaymentEvent } from "./paymentSettlement";
import { cardAmountMinor } from "./wallet";

export type RefundClient = {
  refunds: {
    create(params: { payment_intent: string; amount: number; reason: "requested_by_customer" },
      options: { idempotencyKey: string }): Promise<unknown>;
    retrieve(id: string): Promise<unknown>;
  };
};

const refundSnapshot = z.object({
  id: z.string().regex(/^re_[A-Za-z0-9_]+$/),
  payment_intent: z.string(),
  amount: z.int().positive(),
  currency: z.string(),
  status: z.enum(["succeeded", "pending", "requires_action", "failed", "canceled"]),
});

// One order document is both the fulfillment lock and a durable refund job. After
// a timeout or crash the same provider key is reused, even by a different worker.
async function reconcile(order: InstanceType<typeof Order>, client: RefundClient) {
  const intent = order.paymentIntentId;
  if (!intent || !/^pi_[A-Za-z0-9_]+$/.test(intent)) throw new CustomError("Missing card payment", 409);
  const amount = cardAmountMinor(order);
  const response = order.cancellationRefundId
    ? await client.refunds.retrieve(order.cancellationRefundId)
    : await client.refunds.create({ payment_intent: intent, amount, reason: "requested_by_customer" },
      { idempotencyKey: `highstyle-cancel-${order._id}` });
  const result = refundSnapshot.safeParse(response);
  if (!result.success || result.data.currency !== order.currency || result.data.amount !== amount ||
      result.data.payment_intent !== intent || (order.cancellationRefundId && result.data.id !== order.cancellationRefundId)) {
    throw new CustomError("Refund does not match the payment", 502);
  }
  const refund = result.data;
  if (!order.cancellationRefundId) {
    await Order.updateOne({ _id: order._id, cancellationRefundId: { $exists: false } },
      { $set: { cancellationRefundId: refund.id } });
  }
  if (refund.status === "pending") return;
  if (refund.status !== "succeeded") throw new CustomError("Refund needs reconciliation", 503);
  // An authenticated full-refund response and a signed webhook enter the same
  // transactional ledger. Either can arrive first without crediting stock twice.
  await applyPaymentEvent({
    id: "evt_grace_" + refund.id, type: "charge.refunded", livemode: order.paymentLive,
    data: { object: { payment_intent: intent, amount, amount_refunded: amount, currency: order.currency } },
  });
}

export async function processGraceRefunds(limit = 10, client?: RefundClient) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error("Invalid refund batch size");
  const { mode, enabled } = paymentPolicy();
  if (!enabled) return;
  const now = new Date();
  for (let i = 0; i < limit; i++) {
    const order = await Order.findOneAndUpdate({
      cancellationRequestedAt: { $exists: true }, cancellationRetryAt: { $lte: now }, disputedAt: { $exists: false },
      orderStatus: "PENDING", paymentStatus: "PAID", inventoryStatus: "COMMITTED", paymentLive: mode === "live",
      bgOrderId: { $exists: false }, paymentProvider: { $ne: "TAP" },
    }, { $set: { cancellationRetryAt: new Date(Date.now() + 5 * 60_000) } },
    { sort: { cancellationRetryAt: 1 }, returnDocument: "after" });
    if (!order) break;
    try { await reconcile(order, client ?? getStripe()); }
    catch {
      // Never log provider payloads. Keep shipment locked and retry this job after the lease.
      console.error("Grace refund pending reconciliation", String(order._id));
    }
  }
}
