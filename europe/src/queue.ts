import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { code, RuleError, type Db, type Tx } from "./core.ts";
export function verifyHmacSignature(
  raw: string,
  signature: string,
  secret: string,
) {
  if (!secret || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  return timingSafeEqual(
    createHmac("sha256", secret).update(raw).digest(),
    Buffer.from(signature, "hex"),
  );
}
export async function enqueue(
  tx: Tx,
  id: string,
  kind: string,
  payload: unknown,
  due = new Date(),
) {
  const result = await tx.query(
    "INSERT INTO jobs(id,kind,payload,due) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id",
    [id, kind, JSON.stringify(payload), due],
  );
  return result.rows.length === 1;
}
export async function receive(
  db: Db,
  source: "stripe" | "shipping",
  raw: string,
  signature: string,
  secret: string,
  now = Date.now(),
) {
  const parts = signature.split(",");
  const time = parts.find((v) => v.startsWith("t="))?.slice(2);
  if (
    !time ||
    !/^\d+$/.test(time) ||
    Math.abs(now - Number(time) * 1000) > 300000 ||
    !parts.some(
      (v) =>
        v.startsWith("v1=") &&
        verifyHmacSignature(time + "." + raw, v.slice(3), secret),
    )
  )
    throw new RuleError("Invalid signature or timestamp");
  const event = z
    .object({ id: code, type: code, data: z.unknown() })
    .parse(JSON.parse(raw));
  if (source === "stripe" && event.type !== "payment_intent.succeeded")
    return "ignored";
  const digest = createHash("sha256").update(raw).digest("hex");
  return db.transaction(async (tx) => {
    const result = await tx.query(
      "INSERT INTO webhook_events(source,event_id,digest) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING event_id",
      [source, event.id, digest],
    );
    if (!result.rows.length) {
      const old = await tx.query<{ digest: string }>(
        "SELECT digest FROM webhook_events WHERE source=$1 AND event_id=$2",
        [source, event.id],
      );
      if (old.rows[0].digest !== digest) throw new RuleError("Event conflict");
      return "duplicate";
    }
    await enqueue(tx, source + ":" + event.id, source, event);
    return "queued";
  });
}
export type Job = {
  id: string;
  kind: string;
  payload: unknown;
  attempts: number;
};
export async function processNext(
  db: Db,
  kind: string,
  send: (job: Job) => Promise<void>,
) {
  const claim = await db.query<Job>(
    `UPDATE jobs SET status='running',attempts=attempts+1,due=now()+interval '2 minutes'
 WHERE id=(SELECT id FROM jobs WHERE kind=$1 AND status IN ('queued','failed','running') AND due<=now() ORDER BY due,id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id,kind,payload,attempts`,
    [kind],
  );
  const job = claim.rows[0];
  if (!job) return false;
  try {
    await send(job);
    await db.query(
      "UPDATE jobs SET status='done',last_error=null WHERE id=$1 AND attempts=$2",
      [job.id, job.attempts],
    );
  } catch {
    await db.query(
      "UPDATE jobs SET status=$1,last_error='Handler failed',due=now()+$2 * interval '1 minute' WHERE id=$3 AND attempts=$4",
      [
        job.attempts >= 5 ? "dead" : "failed",
        2 ** Math.min(5, job.attempts),
        job.id,
        job.attempts,
      ],
    );
  }
  return true;
}
