import express = require("express");
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { createAttemptLimiter } from "../Security/http";
import { cjId } from "./catalogPolicy";
import { digest, enqueueCj, type CjHint } from "./tasks";
import { slackInteraction } from "./slack";

export function signedBody(raw: Buffer, secret: string | undefined, signature: string | undefined) {
  if (!secret || !signature || !Buffer.isBuffer(raw)) return false;
  const expected = createHmac("sha256", secret).update(raw).digest("base64");
  const actual = Buffer.from(signature);
  return actual.length === expected.length && timingSafeEqual(actual, Buffer.from(expected));
}

const incoming = z.object({
  type: z.string().min(1).max(64), messageType: z.string().min(1).max(80),
  messageId: z.string().min(1).max(200).optional(), params: z.record(z.string(), z.unknown()),
});
const shipment = z.object({
  cjOrderId: cjId.nullish(), orderId: cjId.nullish(), orderNumber: cjId.nullish(), orderNum: cjId.nullish(),
  privateOutboundOrder: z.boolean().optional(), storeOrderNumbers: z.array(cjId).max(100).optional(),
});

function hint(topic: string, params: Record<string, unknown>): CjHint | null {
  switch (topic) {
    case "PRODUCT": return { pid: cjId.parse(params.pid) };
    case "VARIANT": return { vid: cjId.parse(params.vid) };
    case "STOCK": {
      // CJ sends an object keyed by variant, not a +/- stock delta.
      const vids = z.array(cjId).min(1).max(500).parse(Object.keys(params));
      return { vids: vids.sort() };
    }
    case "ORDER":
    case "LOGISTIC": {
      const row = shipment.parse(params);
      if (row.privateOutboundOrder) return null;
      return { orderId: row.orderId ?? undefined, orderNumber: row.orderNumber ?? undefined,
        cjOrderId: row.cjOrderId ?? undefined, orderNum: row.orderNum ?? undefined,
        storeOrderNumbers: row.storeOrderNumbers };
    }
    default: return null;
  }
}

// Keep only identifiers. Stock, prices and shipment data are re-read from CJ,
// so replaying a stale body cannot move the order back or overwrite a price.
export function webhookTask(raw: Buffer) {
  const body = incoming.parse(JSON.parse(raw.toString("utf8")));
  const params = hint(body.type, body.params);
  if (!params) return null;
  const key = body.messageId ?? digest(raw.toString("utf8"));
  return { kind: "webhook" as const, key, payload: { topic: body.type, params } };
}

const ingress = createAttemptLimiter({ limit: 600, windowMs: 60_000 });
export function cjRoutes() {
  const router = express.Router();
  router.use((req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    if (process.env.CJ_ENABLED !== "true") return res.sendStatus(404);
    ingress(req.ip ?? "unknown");
    next();
  });
  router.post("/cj", express.raw({ type: "application/json", limit: "256kb", inflate: false }), async (req, res) => {
    if (!signedBody(req.body, process.env.CJ_OPEN_ID, req.get("sign"))) return res.sendStatus(401);
    let task;
    try { task = webhookTask(req.body); }
    catch { return res.sendStatus(400); }
    try {
      if (task) await enqueueCj(task);
      return res.status(200).json({ code: 200, result: true });
    } catch { return res.sendStatus(503); }
  });
  router.post("/slack/interactions", express.raw({ type: "application/x-www-form-urlencoded", limit: "128kb", inflate: false }), slackInteraction);
  return router;
}
