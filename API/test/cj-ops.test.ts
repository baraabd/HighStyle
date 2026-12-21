import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import { createHmac, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import express = require("express");
import { Types } from "mongoose";
import { Redis } from "ioredis";
import { requireCjAdmin, sandboxSettings } from "../Cj/access";
import { CjApiError } from "../Cj/client";
import { assertDispatchOpen, audits, changePause, dispatchState, initializeControl } from "../Cj/control";
import { heartbeat, workersReady } from "../Cj/health";
import { classify, runTicket, startQueue } from "../Cj/queue";
import { ensureSlackIndexes, notifyAudit, slackSignature, slackWebhook } from "../Cj/slack";
import { DeferCjTask, enqueueCj, ensureTaskIndexes, tasks } from "../Cj/tasks";
import { cjRoutes, signedBody, webhookTask } from "../Cj/webhooks";
import { disposableDatabase } from "./helpers/database";

const company = new Types.ObjectId().toHexString();
const secret = randomUUID();
const environment = {
  CJ_ENABLED: "true", APP_ENV: "development", NODE_ENV: "development", LIVE_PAYMENTS_APPROVED: "false",
  STRIPE_MODE: "test", MONGODB_ATLAS: "mongodb://127.0.0.1:27018/highstyle_dev?replicaSet=rs0",
  REDIS_URL: "redis://127.0.0.1:6389", CJ_COMPANY_ID: company, CJ_API_KEY: randomUUID(), CJ_OPEN_ID: secret,
  PAYMENTS_ENABLED: "false", SLACK_WEBHOOK_URL: "https://hooks.slack.com/services/TEST/TEST/offline",
  SLACK_SIGNING_SECRET: secret, SLACK_BOT_TOKEN: randomUUID(), SLACK_TEAM_ID: "T01", SLACK_CHANNEL_ID: "C02",
  SLACK_ALLOWED_ADMIN_IDS: "U03",
};

test("CJ is explicit, test-only and scoped to one platform administrator's company", t => {
  const prior = { ...process.env };
  t.after(() => { process.env = prior; });
  assert.equal(sandboxSettings(environment).companyId, company);
  for (const [key, value] of Object.entries({
    APP_ENV: "production", NODE_ENV: "production", STRIPE_MODE: "live", LIVE_PAYMENTS_APPROVED: "true",
    MONGODB_ATLAS: "mongodb://localhost:27018/main?replicaSet=rs0", REDIS_URL: "redis://example.org:6379",
    CJ_COMPANY_ID: "", CJ_API_KEY: "", CJ_OPEN_ID: "", CJ_ENABLED: "false", PAYMENTS_ENABLED: "true",
  })) assert.throws(() => sandboxSettings({ ...environment, [key]: value }));
  const userId = new Types.ObjectId().toHexString();
  const identity = { userId, principalType: "staff", user: { _id: userId, role: "Admin", company } };
  Object.assign(process.env, environment, { PLATFORM_ADMIN_IDS: "" });
  assert.throws(() => requireCjAdmin(identity));
  process.env.PLATFORM_ADMIN_IDS = userId;
  assert.equal(requireCjAdmin(identity).companyId, company);
  assert.throws(() => requireCjAdmin({ ...identity, user: { ...identity.user, company: userId } }));
  assert.throws(() => requireCjAdmin({ ...identity, principalType: "customer" }));
});

const stock = JSON.stringify({ messageId: "a1", type: "STOCK", messageType: "UPDATE",
  params: { "vid-1": [{ quantity: 50, privateField: "never store me" }] } });
const signed = (raw: string) => createHmac("sha256", secret).update(raw).digest("base64");
const slackSign = (body: string, time: string) => "v0=" + createHmac("sha256", secret).update("v0:" + time + ":" + body).digest("hex");

test("raw CJ and Slack signatures reject tampering, missing secrets and stale messages", () => {
  const bytes = Buffer.from(stock);
  assert.ok(signedBody(bytes, secret, signed(stock)));
  assert.ok(!signedBody(bytes, undefined, signed(stock)));
  assert.ok(!signedBody(bytes, secret, signed(stock + " ")));
  assert.deepEqual(webhookTask(bytes)?.payload, { topic: "STOCK", params: { vids: ["vid-1"] } });
  assert.equal(webhookTask(Buffer.from(stock.replace("STOCK", "OTHER"))), null);
  const ts = String(Math.floor(Date.now() / 1000));
  const signature = slackSign(stock, ts);
  assert.ok(slackSignature(bytes, ts, signature, secret));
  assert.ok(!slackSignature(bytes, ts, signature, secret, Date.now() + 301000));
  assert.ok(!slackSignature(bytes, ts, signature + "a", secret));
  assert.throws(() => slackWebhook("https://hooks.slack.com.example.org/services/T/C/id"));
  assert.equal(classify(new CjApiError("private", 503, undefined, true)).retry, true);
  assert.deepEqual(classify(new CjApiError("private", 503, undefined, true, true)),
    { retry: false, code: "RECONCILING" });
});

async function until(predicate: () => Promise<boolean>) {
  const end = Date.now() + 15000;
  while (!await predicate()) {
    if (Date.now() > end) throw new Error("Local queue did not become ready");
    await sleep(50);
  }
}

// Explicit opt-in. Never use an existing Redis instance or a developer's Redis URL.
async function queueProof(binary: string, messages: string[]) {
  const host = "127.0.0.1";
  const probe = createServer().listen(0, host);
  await once(probe, "listening");
  const address = probe.address();
  assert.ok(address && typeof address !== "string");
  const { port } = address;
  await new Promise<void>(resolve => probe.close(() => resolve()));
  const dir = await mkdtemp(join(tmpdir(), "cj-redis-"));
  const password = randomUUID();
  const child = spawn(binary, ["--port", String(port), "--bind", host, "--requirepass", password,
    "--dir", dir, "--save", "", "--appendonly", "no", "--maxmemory-policy", "noeviction"], { stdio: "ignore" });
  const closed = once(child, "close");
  const redis = new Redis({ host, port, password, maxRetriesPerRequest: null, lazyConnect: true });
  redis.on("error", () => {});
  let close: (() => Promise<void>) | undefined;
  try {
    await until(async () => {
      if (child.exitCode !== null) throw new Error("Isolated Redis could not start");
      if (redis.status === "wait" || redis.status === "end") await redis.connect().catch(() => undefined);
      return redis.status === "ready";
    });
    assert.match(await redis.info("server"), new RegExp("process_id:" + child.pid + "\\r?\\n"));
    const audit = await audits().findOne({ source: "SLACK" });
    assert.ok(audit);
    await Promise.all([notifyAudit(redis, audit._id), notifyAudit(redis, audit._id)]);
    assert.equal(messages.length, 1);
    assert.ok(messages[0].includes(audit._id) && messages[0].includes("U03"));
    assert.ok(!messages[0].includes("private reason"));
    let calls = 0;
    const input = { kind: "fulfill", key: "retry", payload: { orderId: "retry" } } as const;
    await enqueueCj(input);
    close = startQueue(redis, company, async row => {
      calls++;
      if (calls === 1) throw new DeferCjTask(1000);
      if (calls === 2) throw new CjApiError("sensitive provider message", 429, undefined, true);
      assert.equal(row.failures, 1);
      return { count: 1 };
    }, "fulfillment");
    await until(async () => Boolean(await tasks().findOne({ key: "retry", status: "DONE", failures: 1 })));
    assert.equal(await enqueueCj(input), false);
    assert.equal(calls, 3);
  } finally {
    await close?.();
    redis.disconnect();
    child.kill();
    await closed;
    await rm(dir, { recursive: true, force: true });
  }
}

test("CJ HTTP inbox, control transactions, Slack confirmation and worker recovery",
  { skip: process.env.RUN_DB_TESTS !== "true", timeout: 60000 }, async t => {
    const prior = { ...process.env };
    t.after(() => { process.env = prior; });
    t.after(await disposableDatabase());
    Object.assign(process.env, environment);
    await Promise.all([initializeControl(company), ensureTaskIndexes(), ensureSlackIndexes()]);
    assert.equal(await workersReady(), false);
    await heartbeat(company, ["webhooks", "monitor", "fulfillment"]);
    assert.equal(await workersReady(), true);
    const app = express();
    app.use("/api/webhooks", cjRoutes());
    const server = app.listen(0, "127.0.0.1");
    t.after(() => { server.closeAllConnections(); server.close(); });
    await once(server, "listening");
    const addr = server.address();
    assert.ok(addr && typeof addr !== "string");
    const origin = "http://127.0.0.1:" + addr.port + "/api/webhooks/";
    const local = globalThis.fetch;
    const post = (body: string, sign = signed(body)) => local(origin + "cj", {
      method: "POST", headers: { "Content-Type": "application/json", sign }, body,
    });
    assert.equal((await post(stock, "bad")).status, 401);
    assert.equal((await post("{}")).status, 400);
    assert.deepEqual(await (await post(stock)).json(), { code: 200, result: true });
    assert.equal((await post(stock + " ")).status, 200);
    assert.equal(await tasks().countDocuments(), 1);
    const row = await tasks().findOne({ kind: "webhook" });
    assert.ok(row && !JSON.stringify(row).includes("privateField"));
    const job = { data: { id: row._id }, async moveToDelayed() { throw new Error("Unexpected delay"); } };
    let deliveries = 0;
    const deliver = async () => ({ count: ++deliveries });
    await Promise.all([runTicket(company, job, deliver), runTicket(company, job, deliver)]);
    assert.equal(deliveries, 1);
    const refresh = (key: string) => enqueueCj({ kind: "refresh", key, payload: { pid: "PID-1" } });
    assert.equal(await refresh("a"), true);
    assert.equal(await refresh("b"), false);
    const read = await tasks().findOne({ key: "a" });
    assert.ok(read);
    await runTicket(company, { ...job, data: { id: read._id } }, async () => {
      assert.equal(await refresh("c"), true);
      return {};
    });
    assert.equal(await tasks().countDocuments({ status: "QUEUED", kind: "refresh" }), 1);

    let nonce = "";
    const messages: string[] = [];
    t.mock.method(globalThis, "fetch", async (url: string | URL, options: RequestInit) => {
      if (String(url) === "https://slack.com/api/views.open") {
        nonce = JSON.parse(String(options.body)).view.private_metadata;
        return Response.json({ ok: true });
      }
      assert.equal(String(url), environment.SLACK_WEBHOOK_URL);
      messages.push(String(options.body));
      return new Response("ok");
    });
    const slack = (event: object, actor = "U03") => {
      const body = new URLSearchParams({ payload: JSON.stringify({ team: { id: "T01" }, user: { id: actor }, ...event }) }).toString();
      const ts = String(Math.floor(Date.now() / 1000));
      return local(origin + "slack/interactions", { method: "POST", body, headers: {
        "Content-Type": "application/x-www-form-urlencoded", "x-slack-signature": slackSign(body, ts),
        "x-slack-request-timestamp": ts,
      } });
    };
    const action = { type: "block_actions", trigger_id: "opaque", channel: { id: "C02" },
      actions: [{ action_id: "cj_kill_switch_enable" }] };
    assert.equal((await slack(action, "U04")).status, 403);
    assert.equal((await slack({ ...action, channel: { id: "C03" } })).status, 403);
    assert.equal((await slack(action)).status, 200);
    assert.ok(nonce);
    assert.equal((await dispatchState(company)).paused, false);
    const submit = (value: string) => slack({ type: "view_submission", view: { callback_id: "cj_confirm", id: "V05",
      private_metadata: nonce, state: { values: { reason: { input: { value } } } } } });
    assert.equal((await (await submit(" ")).json()).response_action, "errors");
    assert.deepEqual(await (await submit("private reason")).json(), { response_action: "clear" });
    await assert.rejects(assertDispatchOpen, DeferCjTask);
    await assert.rejects(changePause({ actor: "admin", paused: false, revision: 0, reason: "stale", source: "ADMIN" }));
    await changePause({ actor: "admin", paused: false, revision: 1, reason: "resume", source: "ADMIN" });
    assert.equal((await submit("private reason")).status, 200);
    await assertDispatchOpen();
    assert.equal(await audits().countDocuments(), 2);
    assert.equal(await tasks().countDocuments({ kind: "alert" }), 2);
    const binary = process.env.REDIS_SERVER_BIN;
    if (binary) {
      await t.test("real Redis/BullMQ delayed ticket and 429 backoff", () => queueProof(binary, messages));
    }
  });
