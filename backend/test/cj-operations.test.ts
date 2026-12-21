import test from "node:test";
import assert from "node:assert/strict";
import { hasValidReason, nextStep, refreshInterval, stages, syncing, toBasisPoints, validTracking } from "../src/Components/Sales/Cj/actions.ts";
import type { Overview } from "../src/Components/Sales/Cj/operations.ts";

const initial = { cjOrderId: "CJ-ORDER", status: "UNPAID", pendingAction: null };

test("CJ simulator allows one sequential step per unblocked order and tracking only after supplier payment", () => {
  for (const [index, status] of stages.entries()) {
    const step = nextStep({ ...initial, status });
    if (status === "CLOSED") {
      assert.equal(step, null);
      continue;
    }
    assert.equal(step?.target, stages[index + 1]);
    assert.equal(step?.action, index === 0 ? "PAY" : "ADVANCE");
    assert.equal(step.canTrack, index !== 0);
  }
  for (const status of ["FAILED", "REVIEW", "QUEUED", "SENDING", "RECONCILING", "RETRY", "CANCELED", "UNKNOWN"]) {
    assert.equal(nextStep({ ...initial, status }), null);
  }
  assert.equal(nextStep({ ...initial, cjOrderId: null }), null);
  assert.equal(nextStep({ ...initial, pendingAction: "PAY" }), null);
});

test("CJ pricing uses integer basis points and rejects excessive or ambiguous input", () => {
  assert.equal(toBasisPoints("0"), 0);
  assert.equal(toBasisPoints("0.29"), 29);
  assert.equal(toBasisPoints("30.03"), 3003);
  assert.equal(toBasisPoints("200"), 20000);
  for (const value of ["", " ", "2e1", "-0.01", "30.025", "200.01", "NaN", "1,23"]) {
    assert.equal(toBasisPoints(value), null);
  }
});

test("operations reject empty audit reasons and invalid tracking numbers", () => {
  assert.equal(hasValidReason("  عطل  "), true);
  for (const value of [" ", "ok ", "a".repeat(241), "alert\nnext"]) assert.equal(hasValidReason(value), false);
  assert.equal(validTracking(" hs-de-1024 "), "HS-DE-1024");
  for (const value of ["xy", "S#XXX", "AA 123", "A".repeat(49)]) assert.equal(validTracking(value), null);
});

test("only active CJ operations use accelerated refresh", () => {
  const overview: Overview = { revision: 1, paused: false, reason: null, queued: 0, active: 0, delayed: 0, failed: 0, runs: [], orders: [], attempts: [] };
  assert.equal(refreshInterval(overview), 60_000);
  assert.equal(refreshInterval({ ...overview, queued: 1 }), 15_000);
  assert.equal(refreshInterval({ ...overview, orders: [{
    ...initial, orderId: "1", trackingNumber: null, carrier: null, pendingAction: "PAY", updatedAt: "",
  }] }), 5000);
  for (const state of ["RUNNING", "QUEUED", "DELAYED"]) assert.equal(syncing(state), true);
  for (const state of ["DONE", "FAILED"]) assert.equal(syncing(state), false);
});
