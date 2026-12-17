import type { Journey, ReturnRequest } from "./operations";

type Payment = Pick<Journey, "paymentStatus" | "refundedAmountMinor">;

function settled(order: Payment) {
  return ["CAPTURED", "PAID"].includes(order.paymentStatus) && order.refundedAmountMinor === 0;
}

type Deadline = Pick<ReturnRequest, "status" | "deadline">;

export function shippingDeadline(request: Deadline | null) {
  return request && ["REQUESTED", "APPROVED"].includes(request.status) ? Date.parse(request.deadline) : Infinity;
}

export function needsReview(order: Journey, now = Date.now()) {
  const request = order.returnRequest;
  if (request && (["REQUESTED", "SHIPPED", "VERIFIED", "RECEIVED", "REFUND_PENDING"].includes(request.status)
    || !(shippingDeadline(request) > now))) return true;
  return Boolean(order.reconciliationPending || order.dispatchError || order.trackingError || ["REVIEW", "RETRY"].includes(order.labelStatus ?? "") ||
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
  const { status, refundId } = request;
  const refundable = settled(order);
  const expired = !(shippingDeadline(request) > now);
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
