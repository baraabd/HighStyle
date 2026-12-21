import { randomUUID } from "node:crypto";
import { Queue, Worker, DelayedError, UnrecoverableError, type Job } from "bullmq";
import { ZodError } from "zod";
import type { Redis } from "ioredis";
import { CjApiError } from "./client";
import type { Execute, TaskResult } from "./execute";
import { DeferCjTask, tasks, type CjTask } from "./tasks";
import CustomError = require("../Utilities/CustomError");

type Ticket = { id: string };
const limit = 5;
const lease = 180_000;
const stale = () => new Date(Date.now() + lease);
export function classify(error: unknown) {
  if (error instanceof CjApiError) {
    return { retry: error.isTransient && !error.ambiguous, code: error.ambiguous ? "RECONCILING" :
      error.cjCode ? "CJ_" + error.cjCode : "HTTP_" + error.statusCode };
  }
  if (error instanceof CustomError) return { retry: error.statusCode === 429 || error.statusCode >= 500, code: "HTTP_" + error.statusCode };
  if (error instanceof ZodError) return { retry: false, code: "CONTRACT_MISMATCH" };
  if (error instanceof Error && /^CJ_[A-Z_]{1,60}$/.test(error.message)) {
    return { retry: error.message === "CJ_SLACK_DELIVERY_FAILED", code: error.message };
  }
  return { retry: true, code: "DEPENDENCY_UNAVAILABLE" };
}

async function finish(row: CjTask, data: TaskResult, errorCode?: string) {
  const updatedAt = new Date();
  const expiresAt = !errorCode && ["reconcile", "subscribe", "catalog", "refresh"].includes(row.kind)
    ? new Date(Date.now() + 30 * 86_400_000) : undefined;
  await tasks().updateOne({ _id: row._id, claim: row.claim }, {
    $unset: { claim: "", nextPublish: "", exclusive: "", ...(!errorCode && { errorCode: "" }) },
    $set: { ...data, updatedAt, status: errorCode ? "FAILED" : "DONE", ...(expiresAt && { expiresAt }),
      ...(errorCode && { errorCode, failures: row.failures + 1 }) },
  });
}

// BullMQ delivers a wake-up. The database, not the contents of the job,
// decides the tenant, action, replay eligibility and retry budget.
export async function runTicket(company: string, job: Pick<Job<Ticket>, "data" | "moveToDelayed">, execute: Execute, token?: string) {
  const { id } = job.data;
  if (typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id)) throw new UnrecoverableError("Invalid CJ ticket");
  const now = new Date();
  const row = await tasks().findOneAndUpdate({
    _id: id, company, $or: [{ status: { $in: ["QUEUED", "DELAYED"] } }, { status: "RUNNING", nextPublish: { $lte: now } }],
  }, {
    $set: { status: "RUNNING", claim: randomUUID(), updatedAt: now, nextPublish: stale() },
  }, { returnDocument: "after" });
  if (!row) return;
  const renewal = setInterval(() => {
    void tasks().updateOne({ _id: id, claim: row.claim }, { $set: { nextPublish: stale() } })
      .catch(() => console.warn("CJ lease renewal unavailable"));
  }, 45_000);
  renewal.unref();
  let result: TaskResult;
  try {
    result = await execute(row);
  } catch (error) {
    const deferred = error instanceof DeferCjTask;
    const failure = classify(error);
    if (!deferred && (!failure.retry || row.failures + 1 >= limit)) {
      await finish(row, {}, failure.code);
      throw new UnrecoverableError(failure.code);
    }
    const delay = deferred ? Math.max(1000, error.ms) : 3000 * 2 ** row.failures;
    const wake = Date.now() + delay;
    const saved = await tasks().updateOne({ _id: id, claim: row.claim }, {
      $unset: { claim: "" },
      $set: { status: "DELAYED", updatedAt: new Date(), nextPublish: new Date(wake + 30_000),
        ...(!deferred && { failures: row.failures + 1, errorCode: failure.code }) },
    });
    if (!saved.modifiedCount) return;
    await job.moveToDelayed(wake, token);
    throw new DelayedError();
  } finally { clearInterval(renewal); }
  await finish(row, result);
}

export function startQueue(redis: Redis, company: string, execute: Execute, channel: "fulfillment" | "webhooks") {
  const name = "cj-" + channel;
  const opts = { connection: redis, prefix: "highstyle:sandbox:" + company };
  const queue = new Queue<Ticket>(name, { ...opts, defaultJobOptions: {
    attempts: limit, backoff: { type: "exponential", delay: 3000 }, removeOnComplete: true, removeOnFail: true,
  } });
  const worker = new Worker<Ticket>(name, (job, token) => runTicket(company, job, execute, token),
    { ...opts, concurrency: channel === "fulfillment" ? 2 : 3 });
  const onError = () => console.error("CJ queue unavailable", { channel });
  queue.on("error", onError);
  worker.on("error", onError);
  worker.on("failed", job => console.warn("CJ job failed", { channel, id: job?.id }));
  const dispatch: CjTask["kind"][] = ["fulfill", "simulate", "refund"];
  let active: Promise<void> | undefined;
  async function publish() {
    const rows = await tasks().find({ company, nextPublish: { $lte: new Date() },
      kind: channel === "fulfillment" ? { $in: dispatch } : { $nin: dispatch },
    }).sort({ nextPublish: 1 }).limit(32).toArray();
    for (const row of rows) {
      // A stale RUNNING record remains eligible for takeover in runTicket.
      await queue.add(row.kind, { id: row._id }, { jobId: row._id, priority: row.kind === "alert" ? 1 : 2 });
      if (row.status !== "RUNNING") {
        await tasks().updateOne({ _id: row._id, nextPublish: row.nextPublish, status: row.status },
          { $set: { nextPublish: stale() } });
      }
    }
  }
  const tick = () => {
    if (!active) active = publish().catch(onError).finally(() => { active = undefined; });
  };
  const timer = setInterval(tick, 1000);
  tick();
  return async () => {
    clearInterval(timer);
    await active;
    await worker.close();
    await queue.close();
  };
}
