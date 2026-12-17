import type { Journey, ReturnRequest } from "./operations";

type Payment = Pick<Journey, "paymentStatus" | "refundedAmountMinor">;

function settled(order: Payment) {
  return ["CAPTURED", "PAID"].includes(order.paymentStatus) && order.refundedAmountMinor === 0;
}

export function needsReview(order: Journey) {
  return Boolean(order.reconciliationPending || order.dispatchError || order.trackingError || order.labelStatus === "REVIEW" ||
    order.paymentStatus === "DISPUTED" || ["REVIEW", "RETRY"].includes(order.dispatchStatus) ||
    order.shipments.some(parcel => parcel.status === "EXCEPTION"));
}

export function shippingActions(order: Journey) {
  const paid = settled(order);
  const pending = !order.reconciliationPending && order.canDispatch && paid && order.orderStatus === "PENDING";
  const sent = order.dispatchStatus === "SENT";
  return {
    retry: pending && (["PENDING", "RETRY"].includes(order.dispatchStatus) || (sent && !!order.dispatchError)),
    reconcile: pending && order.dispatchStatus === "REVIEW",
    poll: sent && !!order.externalOrderId && ["PENDING", "SHIPPED"].includes(order.orderStatus),
    label: pending && sent && !order.dispatchError && order.canUploadLabel === true,
  };
}

export function reviewActions(order: Payment, request: Pick<ReturnRequest, "status" | "deadline" | "refundId">, now: number) {
  const { status, deadline, refundId } = request;
  const refundable = settled(order);
  const expired = !(Date.parse(deadline) > now);
  const allowed = order.paymentStatus !== "DISPUTED";
  return {
    expired,
    approve: status === "REQUESTED" && !expired && refundable,
    verify: allowed && status === "SHIPPED",
    receive: allowed && status === "VERIFIED",
    inspect: status === "RECEIVED" && refundable,
    confirm: allowed && status === "REFUND_PENDING",
    retry: status === "REFUND_PENDING" && refundable && !refundId,
    reject: allowed && ["REQUESTED", "APPROVED", "SHIPPED", "VERIFIED", "RECEIVED"].includes(status),
  };
}
