import test from "node:test";
import assert from "node:assert/strict";
import { orderMoney, orderDate } from "../src/utils/orderMoney.ts";
import { reviewActions, shippingActions, needsReview } from "../src/Components/Sales/Gulf/actions.ts";
import type { Journey } from "../src/Components/Sales/Gulf/operations.ts";

const paid: Journey = {
  orderId: "order-1", bgOrderId: "42", externalOrderId: null, createdAt: new Date(0).toISOString(),
  paymentStatus: "CAPTURED", orderStatus: "PENDING", refundedAmountMinor: 0, canDispatch: true,
  reconciliationPending: false, dispatchStatus: "PENDING", dispatchError: null, dispatchAttempts: 0,
  dispatchLog: [], trackingError: null, labelStatus: null, canUploadLabel: false, supplierStatus: null,
  invoice: null, hsCode: null, country: "KW", carrier: "DHL", amountMinor: 186000, shippingMinor: 18000,
  scale: 1000, currency: "kwd", quantity: 1, title: "Bag", deliveredAt: null, returnDeadline: null,
  shipments: [], returnRequest: null,
};

test("ISO and GraphQL epoch dates agree and invalid values do not produce broken dates", () => {
  assert.equal(orderDate("1715346231000"), orderDate(new Date(1715346231000).toISOString()));
  assert.equal(orderDate("invalid"), "—");
});

test("currency precision follows ISO code and never assumes two decimals for Gulf dinars", () => {
  for (const currency of ["KWD", "BHD", "OMR"]) assert.match(orderMoney({ currency, finalTotal: 7.52 }), /7\.520$/);
  for (const currency of ["SAR", "AED", "QAR"]) assert.match(orderMoney({ currency, finalTotal: 7.52 }), /7\.52$/);
  assert.equal(orderMoney(null), "—");
});

test("supplier ambiguity offers only reconciliation, sandbox and noncaptured payments cannot dispatch", () => {
  const order = { ...paid, dispatchStatus: "REVIEW" };
  assert.equal(needsReview(order), true);
  assert.equal(shippingActions(order).reconcile, true);
  assert.equal(shippingActions(order).retry, false);
  assert.equal(shippingActions({ ...order, dispatchStatus: "RETRY" }).retry, true);
  for (const change of [{ canDispatch: false }, { paymentStatus: "AUTHORIZED" }, { paymentStatus: "DISPUTED" }, { refundedAmountMinor: 1 }]) {
    assert.equal(shippingActions({ ...order, ...change }).reconcile, false);
    assert.equal(shippingActions({ ...order, ...change, dispatchStatus: "RETRY" }).retry, false);
  }
});

test("custom labels require permission and a verified shipping method; polling stops at delivery", () => {
  const sent = { ...paid, dispatchStatus: "SENT", externalOrderId: "122", canUploadLabel: true };
  assert.equal(shippingActions(sent).label, true);
  assert.equal(shippingActions({ ...sent, canUploadLabel: false }).label, false);
  assert.equal(shippingActions({ ...sent, dispatchError: "VERIFY_METHOD" }).label, false);
  assert.equal(shippingActions({ ...sent, orderStatus: "SHIPPED" }).poll, true);
  assert.equal(shippingActions({ ...sent, orderStatus: "DELIVERED" }).poll, false);
});

test("deadlines block approval and a verified warehouse receipt precedes inspection", () => {
  const request = { status: "REQUESTED", refundId: null, deadline: new Date(5000).toISOString() };
  assert.equal(reviewActions(paid, request, 4999).approve, true);
  assert.equal(reviewActions(paid, request, 5000).approve, false);
  for (const status of ["REQUESTED", "APPROVED", "SHIPPED", "VERIFIED", "REJECTED"]) {
    assert.equal(reviewActions(paid, { ...request, status }, 0).inspect, false);
  }
  assert.equal(reviewActions(paid, { ...request, status: "RECEIVED" }, 0).inspect, true);
});

test("refund submission stays locked after provider confirmation, settlement or dispute", () => {
  const request = { status: "REFUND_PENDING", deadline: new Date(0).toISOString(), refundId: null };
  assert.equal(reviewActions(paid, request, 0).retry, true);
  assert.equal(reviewActions(paid, { ...request, refundId: "re_17" }, 0).retry, false);
  assert.equal(reviewActions(paid, { ...request, status: "REFUNDED" }, 0).retry, false);
  assert.equal(reviewActions({ ...paid, paymentStatus: "DISPUTED" }, request, 0).retry, false);
  assert.equal(reviewActions({ ...paid, refundedAmountMinor: 100 }, request, 0).retry, false);
});

test("held reservations needing payment reconciliation are flagged without permitting dispatch", () => {
  const order = { ...paid, dispatchStatus: "PENDING", reconciliationPending: true };
  assert.equal(needsReview(order), true);
  assert.equal(shippingActions(order).retry, false);
  assert.equal(shippingActions({ ...order, dispatchStatus: "REVIEW" }).reconcile, false);
  assert.equal(needsReview({ ...order, reconciliationPending: false }), false);
});

test("the worklist flags label retries and actionable returns without expiring an on-time shipment", () => {
  const request = {
    status: "APPROVED", reason: "SIZE", quantity: 1, note: null, evidence: [], rma: "RMA-1", address: "EU",
    labelUrl: null, deductionMinor: null, refundMinor: null, reviewNote: null, carrier: null,
    trackingNumber: null, deadline: new Date(5000).toISOString(), refundId: null,
  };
  const order = { ...paid, returnRequest: request };
  assert.equal(needsReview({ ...paid, labelStatus: "RETRY" }), true);
  assert.equal(needsReview(order, 4999), false);
  assert.equal(needsReview(order, 5000), true);
  assert.equal(reviewActions(paid, request, 5000).expired, true);
  assert.equal(reviewActions(paid, { ...request, deadline: "invalid" }, 0).expired, true);
  for (const status of ["REQUESTED", "SHIPPED", "VERIFIED", "RECEIVED", "REFUND_PENDING"]) {
    assert.equal(needsReview({ ...paid, returnRequest: { ...request, status } }, 0), true);
  }
  for (const status of ["REJECTED", "REFUNDED"]) {
    assert.equal(needsReview({ ...paid, returnRequest: { ...request, status } }, 6000), false);
  }
  const shipped = reviewActions(paid, { ...request, status: "SHIPPED" }, 6000);
  assert.equal(shipped.expired, false);
  assert.equal(shipped.verify, true);
});
