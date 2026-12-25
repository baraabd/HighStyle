import { z } from "zod";
import { type Db, https } from "./core.ts";
import { processNext } from "./queue.ts";
import { settle, shipment } from "./features/14.ts";
import { deliverMail } from "./features/09.ts";
export async function post(
  url: string,
  id: string,
  payload: unknown,
  token: string,
) {
  const response = await fetch(https.parse(url), {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      "Idempotency-Key": id,
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw Error("Bridge rejected request");
}
export async function tick(db: Db) {
  const envelope = z.object({ data: z.object({ object: z.unknown() }) });
  await processNext(db, "stripe", async (job) =>
    settle(db, envelope.parse(job.payload).data.object),
  );
  await processNext(db, "shipping", async (job) =>
    shipment(db, envelope.parse(job.payload).data.object),
  );
  const metrics = process.env.EU_METRICS_URL,
    key = process.env.EU_METRICS_TOKEN;
  if (metrics && key)
    await processNext(db, "metrics", (job) =>
      post(metrics, job.id, job.payload, key),
    );
  const { EU_BRIDGE_URL: url, EU_BRIDGE_TOKEN: token } = process.env;
  if (url && token) {
    await processNext(db, "dispatch", async (job) => {
      await post(url, job.id, { kind: job.kind, data: job.payload }, token);
      await db.query(
        "UPDATE fulfillments SET status='sent' WHERE dispatch_key=$1 AND status='queued'",
        [job.id],
      );
    });
    await processNext(db, "mail", (job) =>
      deliverMail(db, job, (id, customer, subject, text) =>
        post(url, id, { kind: "mail", customer, subject, text }, token),
      ),
    );
  }
}
export function startWorker(db: Db) {
  const run = async () => {
    try {
      await tick(db);
    } catch {
      console.error("Queue unavailable");
    }
    setTimeout(run, 2000).unref();
  };
  void run();
}
