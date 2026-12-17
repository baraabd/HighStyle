import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

async function load(path) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  return import("data:text/javascript;base64," + Buffer.from(outputText).toString("base64"));
}
const { orderMoney } = await load("../src/utils/orderMoney.ts");
const { reviewActions, shippingActions, needsReview } = await load("../src/Components/Sales/Gulf/actions.ts");
const paid = { paymentStatus: "CAPTURED", orderStatus: "PENDING", refundedAmountMinor: 0, canDispatch: true, shipments: [] };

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
  const request = { status: "REQUESTED", deadline: new Date(5000).toISOString() };
  assert.equal(reviewActions(paid, request, 4999).approve, true);
  assert.equal(reviewActions(paid, request, 5000).approve, false);
  for (const status of ["REQUESTED", "APPROVED", "SHIPPED", "VERIFIED", "REJECTED"]) {
    assert.equal(reviewActions(paid, { ...request, status }, 0).inspect, false);
  }
  assert.equal(reviewActions(paid, { ...request, status: "RECEIVED" }, 0).inspect, true);
});

test("refund submission stays locked after provider confirmation, settlement or dispute", () => {
  const request = { status: "REFUND_PENDING" };
  assert.equal(reviewActions(paid, request, 0).retry, true);
  assert.equal(reviewActions(paid, { ...request, refundId: "re_17" }, 0).retry, false);
  assert.equal(reviewActions(paid, { status: "REFUNDED" }, 0).retry, false);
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
