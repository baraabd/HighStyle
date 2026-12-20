import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express = require("express");
import cookieParser = require("cookie-parser");
import bcrypt = require("bcryptjs");
import mongoose = require("mongoose");
import Customer = require("../Model/customerModel");
import { passkeyRoutes } from "../Routes/passkeyRoutes";
import { consumeChallenge, startChallenge } from "../Security/passkeyChallenge";
import { passkeyOrigin, type PasskeyProvider } from "../Security/passkeyProvider";
import { authenticateUser } from "../Utilities/authUtils";
import { disposableDatabase } from "./helpers/database";

const origin = "http://localhost:3000";
const env = {
  HIGHSTYLE_MAISON_ENABLED: "true", HIGHSTYLE_PASSKEYS_ENABLED: "true",
  FRONTEND_URL: origin, CORS_ALLOWED_ORIGINS: origin, NODE_ENV: "test",
  JWT_SECRET: randomBytes(48).toString("hex"),
};

test("passkey enrollment requires two flags, an exact configured origin and a session secret", () => {
  assert.deepEqual(passkeyOrigin(env), { origin, rpID: "localhost" });
  for (const patch of [
    { HIGHSTYLE_PASSKEYS_ENABLED: "false" }, { HIGHSTYLE_MAISON_ENABLED: "false" },
    { FRONTEND_URL: origin + "/shop" }, { JWT_SECRET: "" }, { NODE_ENV: "production" },
    { CORS_ALLOWED_ORIGINS: "http://localhost:3001" },
    { FRONTEND_URL: "http://preview.invalid", CORS_ALLOWED_ORIGINS: "http://preview.invalid" },
  ]) assert.equal(passkeyOrigin({ ...env, ...patch }), null);
  const production = "https://shop.example";
  assert.deepEqual(passkeyOrigin({ ...env, NODE_ENV: "production", FRONTEND_URL: production, CORS_ALLOWED_ORIGINS: production }),
    { origin: production, rpID: "shop.example" });
});

test("malformed cookies never reach a database", async () => {
  for (const token of ["", "broken", null, { id: "" }]) {
    assert.equal(await consumeChallenge(token, origin, "login"), null);
  }
});

const isolated = process.env.RUN_DB_TESTS === "true";
test("ceremonies bind origin and purpose, expire promptly and are single-use under concurrent verification",
  { skip: !isolated }, async t => {
    t.after(await disposableDatabase());
    const token = await startChallenge(origin, "login-challenge", { operation: "login" });
    assert.equal(await consumeChallenge(token, origin, "enroll"), null);
    assert.equal(await consumeChallenge(token, "http://localhost:3001", "login"), null);
    const results = await Promise.all([consumeChallenge(token, origin, "login"), consumeChallenge(token, origin, "login")]);
    assert.deepEqual(results.filter(Boolean).map(item => item?.challenge), ["login-challenge"]);
    const expired = await startChallenge(origin, "expired", { operation: "login" });
    await mongoose.connection.db!.collection("passkey_challenges").updateOne({ challenge: "expired" },
      { $set: { expiresAt: new Date(0) } });
    assert.equal(await consumeChallenge(expired, origin, "login"), null);
  });

test("route integration with a test verifier requires step-up, UV, a matching handle and a fresh challenge",
  { skip: !isolated }, async t => {
    const original = { ...process.env };
    Object.assign(process.env, env, { COOKIE_SAME_SITE: "lax", COOKIE_SECURE: "false" });
    t.after(() => { process.env = original; });
    t.after(await disposableDatabase());
    const password = randomBytes(20).toString("hex");
    const account = await Customer.create({
      firstname: "Test", lastname: "Customer", email: "passkey@example.invalid", password: await bcrypt.hash(password, 4),
    });
    let uv = false;
    const provider: PasskeyProvider = {
      async generateAuthenticationOptions() { return { challenge: "login" }; },
      async generateRegistrationOptions() { return { challenge: "register", user: { id: "handle" } }; },
      async verifyRegistrationResponse(input) {
        assert.equal(input.expectedChallenge, "register");
        assert.equal(input.requireUserVerification, true);
        return { verified: true, registrationInfo: { userVerified: true,
          credential: { id: "credential", counter: 0, publicKey: new Uint8Array([1, 2]) } } };
      },
      async verifyAuthenticationResponse(input) {
        assert.equal(input.expectedChallenge, "login");
        assert.equal(input.expectedOrigin, origin);
        assert.equal(input.expectedRPID, "localhost");
        assert.equal(input.credential.id, "credential");
        return { verified: true, authenticationInfo: { userVerified: uv, newCounter: 1 } };
      },
    };
    const app = express();
    app.use(cookieParser(), express.json(), passkeyRoutes(
      async () => ({ principalType: "customer", userId: String(account._id), user: account }), async () => provider));
    app.use((err: Error & { statusCode?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      res.sendStatus(err.statusCode ?? 500);
    });
    const http = app.listen(0, "127.0.0.1");
    t.after(() => { http.closeAllConnections(); http.close(); });
    await once(http, "listening");
    const address = http.address();
    assert.ok(address && typeof address !== "string");
    const base = "http://127.0.0.1:" + address.port + "/";
    const send = (path: string, data = {}, cookie = "", from = origin) => fetch(base + path, {
      method: "POST", headers: { Origin: from, "Content-Type": "application/json", "X-HighStyle-Client": "storefront", Cookie: cookie },
      body: JSON.stringify(data),
    });
    const challenge = async (path: string) => {
      const result = await send(path, path === "enroll" ? { password } : {});
      assert.equal(result.status, 200);
      const header = result.headers.get("set-cookie");
      assert.ok(header);
      assert.ok(header.includes("HttpOnly") && header.includes("SameSite=Strict"));
      return header.split(";")[0];
    };
    const credential = { type: "public-key", id: "credential", rawId: "credential", response: { userHandle: "handle" } };
    assert.equal((await send("login", {}, "", "http://localhost:3001")).status, 403);
    assert.equal((await send("enroll", { password: "incorrect" })).status, 401);
    assert.equal((await send("register", credential, await challenge("enroll"))).status, 200);
    assert.equal((await send("authenticate", credential, await challenge("login"))).status, 401);
    uv = true;
    const mismatched = { ...credential, response: { userHandle: "other" } };
    assert.equal((await send("authenticate", mismatched, await challenge("login"))).status, 401);
    const cookie = await challenge("login");
    const result = await send("authenticate", credential, cookie);
    assert.equal(result.status, 200);
    const token = result.headers.getSetCookie().find(value => value.startsWith("hs_customer_token="))?.split(";")[0].split("=")[1];
    assert.equal((await authenticateUser(token)).userId, String(account._id));
    assert.equal((await send("authenticate", credential, cookie)).status, 401);
    assert.equal((await send("remove", { password: "invalid" })).status, 401);
    assert.equal((await send("remove", { password })).status, 200);
    assert.equal((await authenticateUser(token)).userId, null);
    assert.equal(await Customer.exists({ "passkey.id": "credential" }), null);
  });
