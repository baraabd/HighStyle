import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import { z } from "zod";
import { cjCompanyId } from "./access";
import { audits, changePause, dispatchState } from "./control";
import { cjDatabase, digest, taskCounts } from "./tasks";
import type { Redis } from "ioredis";

const adminList = () => (process.env.SLACK_ALLOWED_ADMIN_IDS ?? "").split(",").map(value => value.trim()).filter(Boolean);
const enabled = () => Boolean(process.env.SLACK_SIGNING_SECRET && process.env.SLACK_BOT_TOKEN &&
  process.env.SLACK_TEAM_ID && process.env.SLACK_CHANNEL_ID && adminList().length);
const actions = ["cj_kill_switch_enable", "cj_kill_switch_disable"] as const;
const slackId = z.string().regex(/^[A-Z0-9]{2,64}$/);
const base = z.object({ team: z.object({ id: slackId }), user: z.object({ id: slackId }) });
const interaction = z.discriminatedUnion("type", [
  base.extend({ type: z.literal("block_actions"), trigger_id: z.string().min(1).max(512),
    channel: z.object({ id: slackId }), actions: z.array(z.object({ action_id: z.enum(actions) })).length(1) }),
  base.extend({ type: z.literal("view_submission"), view: z.object({ callback_id: z.literal("cj_confirm"),
    private_metadata: z.uuid(), id: slackId, state: z.object({ values: z.object({
      reason: z.object({ input: z.object({ value: z.string().nullish() }) }),
    }) }),
  }) }),
]);
type Modal = {
  _id: string; actor: string; company: string; paused: boolean; revision: number;
  expiresAt: Date; team: string; channel: string;
};
const modals = () => cjDatabase().collection<Modal>("cj_modals");
export async function ensureSlackIndexes() {
  await modals().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
}

export function slackSignature(raw: Buffer, timestamp: string | undefined, sign: string | undefined,
  secret: string | undefined, now = Date.now()) {
  if (!Buffer.isBuffer(raw) || !timestamp || !/^\d{10}$/.test(timestamp) || !secret || !sign ||
    Math.abs(now / 1000 - Number(timestamp)) > 300) return false;
  const expected = Buffer.from("v0=" + createHmac("sha256", secret).update("v0:" + timestamp + ":").update(raw).digest("hex"));
  const value = Buffer.from(sign);
  return expected.length === value.length && timingSafeEqual(value, expected);
}

const plain = (text: string) => ({ type: "plain_text", text });
const formError = (reason: string) => ({ response_action: "errors", errors: { reason } });
const open = async (trigger: string, modal: Modal) => {
  const response = await fetch("https://slack.com/api/views.open", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(1500),
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + process.env.SLACK_BOT_TOKEN },
    body: JSON.stringify({ trigger_id: trigger, view: {
      type: "modal", callback_id: "cj_confirm", private_metadata: modal._id,
      title: plain(modal.paused ? "تأكيد إيقاف CJ" : "تأكيد استئناف CJ"),
      submit: plain("تأكيد"), close: plain("إلغاء"),
      blocks: [{ type: "input", block_id: "reason", label: plain("سبب القرار دون بيانات شخصية"),
        element: { type: "plain_text_input", action_id: "input", min_length: 3, max_length: 200 } }],
    } }),
  });
  if (!response.ok || !z.object({ ok: z.literal(true) }).safeParse(await response.json()).success) {
    throw new Error("CJ_SLACK_MODAL_FAILED");
  }
};

export async function slackInteraction(req: Request, res: Response) {
  if (!enabled()) return res.sendStatus(404);
  if (!slackSignature(req.body, req.get("x-slack-request-timestamp"), req.get("x-slack-signature"),
    process.env.SLACK_SIGNING_SECRET)) return res.sendStatus(401);
  let input;
  try {
    const payload = new URLSearchParams(req.body.toString("utf8")).get("payload");
    input = interaction.parse(JSON.parse(payload ?? ""));
  } catch { return res.sendStatus(400); }
  const actor = input.user.id;
  const company = cjCompanyId();
  if (input.team.id !== process.env.SLACK_TEAM_ID || !adminList().includes(actor)) return res.sendStatus(403);
  try {
    if (input.type === "block_actions") {
      if (input.channel.id !== process.env.SLACK_CHANNEL_ID) return res.sendStatus(403);
      const state = await dispatchState(company);
      const paused = input.actions[0].action_id === actions[0];
      if (state.paused === paused) return res.json({ response_type: "ephemeral", text: "الحالة لم تتغير" });
      const modal: Modal = { _id: randomUUID(), company, actor, paused, revision: state.revision,
        team: input.team.id, channel: input.channel.id, expiresAt: new Date(Date.now() + 300_000) };
      await modals().insertOne(modal, { timeoutMS: 450 });
      await open(input.trigger_id, modal);
      return res.status(200).end();
    }
    // Never derive an action from untrusted metadata. It is an opaque nonce,
    // tied to an operator, a workspace, a company and one control revision.
    const reason = input.view.state.values.reason.input.value?.trim() ?? "";
    if (reason.length < 3 || reason.length > 200 || /[\x00-\x1f]/.test(reason)) return res.json(formError("اكتب سببًا من 3 إلى 200 حرف."));
    const modal = await modals().findOne({ _id: input.view.private_metadata, company, actor,
      team: input.team.id, channel: process.env.SLACK_CHANNEL_ID, expiresAt: { $gt: new Date() } });
    if (!modal) return res.sendStatus(403);
    await changePause({ source: "SLACK", actor, paused: modal.paused, reason,
      revision: modal.revision, requestId: digest("slack-" + modal._id) });
    return res.json({ response_action: "clear" });
  } catch (error) {
    if (input.type === "view_submission") return res.json(formError("تعذر التأكيد. تحقّق من الحالة وافتح النافذة من جديد."));
    return res.sendStatus(503);
  }
}

export function slackWebhook(value?: string) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.origin === "https://hooks.slack.com" && !url.username && !url.password &&
      /^\/services\/[\w-]+\/[\w-]+\/[\w-]+$/.test(url.pathname) && !url.search && !url.hash) return url;
  } catch { /* Reject all other destinations. */ }
  throw new Error("CJ_SLACK_WEBHOOK_INVALID");
}

async function notify(redis: Redis, key: string, title: string, details: string, paused: boolean) {
  const destination = slackWebhook(process.env.SLACK_WEBHOOK_URL);
  if (!destination) return;
  const identity = randomUUID();
  const cooldown = "hs:cj:sandbox:" + cjCompanyId() + ":alert:" + key;
  if (!await redis.set(cooldown, identity, "EX", 900, "NX")) return;
  const blocks: object[] = [{ type: "header", text: plain(title) }, { type: "section", text: plain(details) }];
  if (enabled()) blocks.push({ type: "actions", elements: [{ type: "button", text: plain(paused ? "استئناف" : "إيقاف مؤقت"),
    style: paused ? "primary" : "danger", action_id: actions[paused ? 1 : 0] }] });
  try {
    const response = await fetch(destination, { method: "POST", redirect: "error", signal: AbortSignal.timeout(4000),
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: title, blocks }) });
    if (!response.ok) throw new Error("CJ_SLACK_DELIVERY_FAILED");
  } catch {
    await redis.eval("if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) end return 0", 1, cooldown, identity);
    throw new Error("CJ_SLACK_DELIVERY_FAILED");
  }
}

export async function notifyAudit(redis: Redis, id: string) {
  const audit = await audits().findOne({ _id: id, company: cjCompanyId() });
  if (!audit) throw new Error("CJ_AUDIT_MISSING");
  await notify(redis, "audit:" + id, audit.paused ? "CJ Sandbox · تم إيقاف الإرسال" : "CJ Sandbox · تم استئناف الإرسال",
    "Audit " + id + " · " + audit.source + " " + audit.actor + " · " + audit.createdAt.toISOString(), audit.paused);
}

export async function monitorBacklog(redis: Redis) {
  if (!process.env.SLACK_WEBHOOK_URL) return;
  const company = cjCompanyId();
  const counts = await taskCounts(company);
  if (counts.delayed + counts.queued < 10) return;
  const state = await dispatchState(company);
  await notify(redis, "backlog", state.paused ? "CJ Sandbox · تراكم أثناء التوقف" : "CJ Sandbox · تراكم الطلبات",
    "Delayed " + counts.delayed + " · Waiting " + counts.queued + " · Active " + counts.active + " · Failed " + counts.failed, state.paused);
}
