import { cjDatabase } from "./tasks";
import { cjCompanyId } from "./access";
import { CjApiError } from "./client";

import { CJ_STAGES as stages } from "../shared/cjCatalog.js";
export { stages };
export type SupplierStage = typeof stages[number];
type Progress = SupplierStage | "SENDING" | "RETRY" | "FAILED" | "RECONCILING" | "REVIEW";
type Attempt = {
  status: "SUCCESS" | "FAILED_TRANSIENT" | "FAILED_PERMANENT" | "RECONCILING";
  attemptNo: number; durationMs: number; createdAt: Date;
  errorCode?: string; httpStatus?: number; cjCode?: number;
};

export type Dispatch = {
  _id: string; company: string; cjOrderId?: string; orderNumber: string;
  status: Progress; lastStage?: SupplierStage; quantity: number; revision: number; updatedAt: Date;
  trackingNumber?: string; carrier?: string; nextCheckAt?: Date;
  checks: number; attemptNo: number; attempts: Attempt[];
};

export type Simulation = {
  _id: string; orderId: string; company: string; action: "PAY" | "TRACK" | "ADVANCE";
  createdAt: Date; target?: 400 | 500 | 600 | 700; trackingNumber?: string;
};

export function ledger() {
  const db = cjDatabase();
  return {
    dispatch: db.collection<Dispatch>("cj_fulfillments"),
    simulations: db.collection<Simulation>("cj_simulations"),
  };
}

export function currentCompany() {
  if (process.env.STRIPE_MODE !== "test" || process.env.LIVE_PAYMENTS_APPROVED === "true") throw new CjApiError("CJ sandbox disabled", 403);
  return cjCompanyId();
}

export async function ensureFulfillmentIndexes() {
  const { dispatch, simulations } = ledger();
  await Promise.all([
    dispatch.createIndex({ cjOrderId: 1 }, { unique: true, sparse: true }),
    dispatch.createIndex({ orderNumber: 1 }, { unique: true }),
    dispatch.createIndex({ company: 1, nextCheckAt: 1 }, { partialFilterExpression: { nextCheckAt: { $exists: true } } }),
    dispatch.createIndex({ company: 1, updatedAt: -1 }),
    simulations.createIndex({ company: 1, orderId: 1, createdAt: -1 }),
  ]);
}

export async function dueReconciliations(limit = 25) {
  const rows = await ledger().dispatch.find({ company: currentCompany(), nextCheckAt: { $lte: new Date() } })
    .sort({ nextCheckAt: 1 }).limit(limit).project<{ _id: string }>({ _id: 1 }).toArray();
  return rows.map(row => row._id);
}

// Each order embeds at most five attempts. Reserving an attempt and recording
// its outcome use the same durable record as the external-order identity.
export async function fulfillmentOverview(companyId: string, limit = 25) {
  const rows = await ledger().dispatch.find({ company: companyId }).sort({ updatedAt: -1 }).limit(limit).toArray();
  const orders = rows.map(row => ({
    orderId: row._id, cjOrderId: row.cjOrderId ?? null, status: row.status,
    trackingNumber: row.trackingNumber ?? null, carrier: row.carrier ?? null, updatedAt: row.updatedAt.toISOString(),
  }));
  const attempts = rows.flatMap(row => row.attempts.map(entry => ({
    id: row._id + "-" + entry.attemptNo, orderId: row._id, status: entry.status, attemptNo: entry.attemptNo,
    durationMs: entry.durationMs, errorCode: entry.errorCode ?? null, createdAt: entry.createdAt.toISOString(),
  }))).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  return { orders, attempts };
}

export function attempt(row: Dispatch, status: Attempt["status"], error?: CjApiError): Attempt {
  return {
    attemptNo: row.attemptNo, status, durationMs: Math.max(0, Date.now() - row.updatedAt.getTime()),
    createdAt: new Date(), ...(error && {
      httpStatus: error.statusCode, cjCode: error.cjCode,
      errorCode: error.cjCode != null ? "CJ_" + error.cjCode : error.statusCode ? "HTTP_" + error.statusCode : "UNKNOWN_RESULT",
    }),
  };
}
