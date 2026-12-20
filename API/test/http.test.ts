import { graphqlResponse } from "./helpers/responses";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import jwt from "jsonwebtoken";
import Stripe from "stripe";
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "http-tests-only-not-a-deployment-key";
process.env.STRIPE_SECRET_KEY = "sk_test_ci_placeholder_not_a_real_key";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_ci_only";
process.env.CORS_ALLOWED_ORIGINS = "http://localhost:3000,http://localhost:3001";
import { createApp } from "../app";
import { cookieOptions, createAttemptLimiter, allowedOrigins, validatePassword } from "../Security/http";
let http: import("node:http").Server;
let server: { stop(): Promise<void> };
let base: string;
before(async () => {
  const application = await createApp();
  server = application.server;
  http = application.app.listen(0, "127.0.0.1");
  await once(http, "listening");
  const address = http.address();
  assert.ok(address && typeof address !== "string");
  base = `http://127.0.0.1:${address.port}`;
});
after(async () => {
  http?.closeAllConnections();
  if (http) await new Promise<void>(resolve => http.close(() => resolve()));
  await server?.stop();
});
const payload = JSON.stringify({ id: "evt_ci_signature", type: "customer.created", livemode: false, data: { object: { id: "cus_ci" } } });
const signed = (value: string) => Stripe.webhooks.generateTestHeaderString({ payload: value, secret: "whsec_ci_only" });
const webhook = (body: string, signature?: string) => fetch(`${base}/webhook`, { method: "POST", headers: { "Content-Type": "application/json", ...(signature ? { "Stripe-Signature": signature } : {}) }, body });

test("the real webhook route verifies a signed raw payload before JSON parsing", async () => {
  const response = await webhook(payload, signed(payload));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { received: true, ignored: true });
});
test("an altered body and missing signatures are rejected", async () => {
  assert.equal((await webhook(payload + " ", signed(payload))).status, 400);
  assert.equal((await webhook(payload)).status, 400);
});
test("a missing webhook secret never falls back to trusting JSON", async () => {
  delete process.env.STRIPE_WEBHOOK_SECRET;
  try { assert.equal((await webhook(payload, signed(payload))).status, 503); }
  finally { process.env.STRIPE_WEBHOOK_SECRET = "whsec_ci_only"; }
});
test("legacy undefined POST / handler is not exposed", async () => assert.equal((await fetch(base, { method: "POST" })).status, 404));
test("readiness is not successful while MongoDB is disconnected", async () => {
  assert.equal((await fetch(`${base}/health/live`)).status, 200);
  assert.equal((await fetch(`${base}/health/ready`)).status, 503);
});
test("CORS permits only configured origins with credentials", async () => {
  const good = await fetch(`${base}/graphql`, { method: "OPTIONS", headers: { Origin: "http://localhost:3001", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type,apollo-require-preflight" } });
  assert.equal(good.status, 204);
  assert.equal(good.headers.get("access-control-allow-origin"), "http://localhost:3001");
  assert.equal(good.headers.get("access-control-allow-credentials"), "true");
  assert.equal((await fetch(`${base}/graphql`, { method: "OPTIONS", headers: { Origin: "https://untrusted.example", "Access-Control-Request-Method": "POST" } })).status, 403);
});
test("Apollo on Express 5 accepts a preflighted GET without a JSON body and enforces CSRF", async () => {
  const url = new URL("/graphql", base);
  url.searchParams.set("query", "{ __typename }");
  const response = await fetch(url, { headers: { "Apollo-Require-Preflight": "true" } });
  assert.equal(response.status, 200);
  assert.deepEqual(graphqlResponse.parse(await response.json()).data, { __typename: "Query" });
  assert.equal((await fetch(url)).status, 400);
});
test("public requests never inherit an environment token", async () => {
  assert.ok(process.env.JWT_SECRET);
  process.env.TOKEN = jwt.sign({ userId: "111111111111111111111111" }, process.env.JWT_SECRET, { expiresIn: "1h" });
  try {
    const response = await fetch(`${base}/graphql`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: "{getAllOrders{totalCount}}" }) });
    assert.equal(graphqlResponse.parse(await response.json()).errors?.[0]?.extensions.code, "UNAUTHENTICATED");
  } finally { delete process.env.TOKEN; }
});
test("anonymous multipart uploads are rejected before storing file data", async () => {
  const response = await fetch(`${base}/graphql`, { method: "POST", headers: { "Content-Type": "multipart/form-data; boundary=ci" }, body: "--ci--\r\n" });
  assert.equal(response.status, 401);
});
test("cookie policy is shared, explicit, and forbids insecure SameSite=None", () => {
  assert.deepEqual(cookieOptions(1000, { NODE_ENV: "test" }), { httpOnly: true, secure: false, sameSite: "lax", path: "/", maxAge: 1000 });
  assert.throws(() => cookieOptions(null, { COOKIE_SAME_SITE: "none" }));
  assert.equal(cookieOptions(null, { NODE_ENV: "production", COOKIE_SAME_SITE: "none" }).secure, true);
});
test("production CORS cannot silently use wildcard or localhost defaults", () => {
  assert.throws(() => allowedOrigins({ NODE_ENV: "production" }));
  assert.throws(() => allowedOrigins({ NODE_ENV: "production", CORS_ALLOWED_ORIGINS: "*" }));
  assert.throws(() => allowedOrigins({ NODE_ENV: "production", CORS_ALLOWED_ORIGINS: "http://store.example" }));
});
test("authentication throttling is bounded and expires without weakening active limits", () => {
  let time = 0;
  const limit = createAttemptLimiter({ limit: 2, windowMs: 10, capacity: 1, now: () => time });
  limit("one"); limit("one");
  assert.throws(() => limit("one"), { statusCode: 429 });
  assert.throws(() => limit("two"), { statusCode: 429 });
  time = 11; limit("two");
});
test("password limits account for bcrypt's UTF-8 byte limit", () => {
  assert.throws(() => validatePassword("short"));
  assert.throws(() => validatePassword("😀".repeat(20)));
  assert.equal(validatePassword("correct-horse-2026"), undefined);
});

test("storefront enhancements default to unavailable and reject untrusted or non-JSON writes", async () => {
  const prior = process.env.HIGHSTYLE_MAISON_ENABLED;
  const path = base + "/account";
  try {
    delete process.env.HIGHSTYLE_MAISON_ENABLED;
    for (const route of ["/account", "/storefront/cart/snapshot", "/passkeys", "/checkout-context", "/buyer-insights/123"]) {
      const response = await fetch(base + route);
      assert.equal(response.status, 404, route);
      assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    }
    process.env.HIGHSTYLE_MAISON_ENABLED = "true";
    const missing = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(missing.status, 403);
    const form = await fetch(path, { method: "POST", headers: { Origin: "http://localhost:3000" }, body: "test" });
    assert.equal(form.status, 415);
    const foreign = await fetch(path, { method: "PATCH", headers: {
      Origin: "https://other.invalid", "Content-Type": "application/json",
    }, body: "{}" });
    assert.equal(foreign.status, 403);
  } finally {
    if (prior === undefined) delete process.env.HIGHSTYLE_MAISON_ENABLED;
    else process.env.HIGHSTYLE_MAISON_ENABLED = prior;
  }
});
