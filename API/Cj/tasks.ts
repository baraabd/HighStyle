import { createHash } from "node:crypto";
import { connection, type ClientSession } from "mongoose";
import { cjCompanyId } from "./access";
import type { z } from "zod";
import type { cjCatalogRequest } from "./catalogPolicy";

export type CjHint = {
  pid?: string; vid?: string; vids?: string[]; orderNumber?: string; orderNum?: string;
  orderId?: string; cjOrderId?: string; storeOrderNumbers?: string[]; privateOutboundOrder?: boolean;
};
type Payloads = {
  fulfill: { orderId: string };
  reconcile: { orderId: string };
  refund: { returnId: string };
  simulate: { expectedStatus: string; orderId: string; action: "PAY" | "ADVANCE" | "TRACK"; trackingNumber?: string };
  catalog: z.output<typeof cjCatalogRequest>;
  refresh: { pid: string };
  subscribe: { pids: string[] };
  webhook: { topic: string; params: CjHint };
  alert: { auditId: string };
};
export type TaskInput = { [K in keyof Payloads]: { kind: K; key: string; payload: Payloads[K] } }[keyof Payloads];
export type CjTask = TaskInput & {
  _id: string; company: string; status: "QUEUED" | "RUNNING" | "DELAYED" | "FAILED" | "DONE";
  createdAt: Date; updatedAt: Date; nextPublish?: Date; claim?: string; errorCode?: string;
  failures: number; exclusive?: string; queuedRead?: string; variants?: number; count?: number; totalPages?: number; expiresAt?: Date;
};

export class DeferCjTask extends Error {
  constructor(readonly ms: number) { super("CJ task deferred"); }
}

export function cjDatabase() {
  const db = connection.db;
  if (!db) throw new Error("CJ database unavailable");
  return db;
}

export const tasks = () => cjDatabase().collection<CjTask>("cj_tasks");
export const digest = (id: string) => createHash("sha256").update(id).digest("hex");

export async function ensureTaskIndexes() {
  await tasks().createIndexes([
    { key: { company: 1, nextPublish: 1 }, partialFilterExpression: { nextPublish: { $exists: true } } },
    { key: { company: 1, kind: 1, createdAt: -1 } },
    { key: { company: 1, status: 1 } },
    { key: { exclusive: 1 }, unique: true, sparse: true },
    // Coalesce bursts until a reader claims the task. A later hint still
    // schedules a fresh observation if the previous one is already in flight.
    { key: { queuedRead: 1 }, unique: true, partialFilterExpression: { status: "QUEUED", queuedRead: { $exists: true } } },
    { key: { expiresAt: 1 }, expireAfterSeconds: 0 },
  ]);
}

// Stripe capture, CJ intake and local actions use the same persistent inbox/outbox.
// Only a digest crosses into Redis. Redelivery after a broker outage uses the same ID.
export async function enqueueCj(input: TaskInput, session?: ClientSession, company = cjCompanyId()) {
  const _id = digest(JSON.stringify([company, input.kind, input.key]));
  const now = new Date();
  const exclusive = input.kind === "simulate" ? company + "-order-" + input.payload.orderId
    : input.kind === "catalog" ? company + "-catalog-" + digest(JSON.stringify(input.payload)) : undefined;
  const queuedRead = input.kind === "refresh" ? company + "-product-" + input.payload.pid
    : input.kind === "reconcile" ? company + "-order-" + input.payload.orderId : undefined;
  const row: CjTask = {
    ...input, company, _id, status: "QUEUED", failures: 0, createdAt: now, updatedAt: now,
    nextPublish: now, ...(exclusive && { exclusive }), ...(queuedRead && { queuedRead }),
  };
  try {
    const write = await tasks().updateOne({ _id }, { $setOnInsert: row }, {
      session, upsert: true, ...(!session ? { writeConcern: { w: "majority" as const }, timeoutMS: 2000 } : {}),
    });
    return write.upsertedCount === 1;
  } catch (error) {
    if (!session && queuedRead && error instanceof Error && "code" in error && error.code === 11000) return false;
    throw error;
  }
}

export async function taskCounts(company: string) {
  const count = (status: CjTask["status"]) => tasks().countDocuments({ company, status });
  const [queued, delayed, failed, active] = await Promise.all([
    count("QUEUED"), count("DELAYED"), count("FAILED"), count("RUNNING"),
  ]);
  return { queued, delayed, failed, active };
}
