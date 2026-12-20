import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { resolveListenHost } from "../Security/listenAddress";

test("development and test default to IPv4 loopback", () => {
  for (const NODE_ENV of ["development", "test"]) {
    assert.equal(resolveListenHost({ NODE_ENV }), "127.0.0.1");
    assert.equal(resolveListenHost({ NODE_ENV, API_BIND_HOST: "" }), "127.0.0.1");
  }
  assert.equal(resolveListenHost({ NODE_ENV: "production", APP_ENV: "development" }), "127.0.0.1");
});
test("hosted default binding is unchanged", () => {
  for (const APP_ENV of ["staging", "production"]) {
    assert.equal(resolveListenHost({ NODE_ENV: "production", APP_ENV }), undefined);
  }
  assert.equal(resolveListenHost({ NODE_ENV: "production", API_BIND_HOST: "0.0.0.0" }), "0.0.0.0");
  assert.equal(resolveListenHost({ NODE_ENV: "production", API_BIND_HOST: "::" }), "::");
});
test("local APIs reject wildcard and non-loopback interfaces", () => {
  for (const API_BIND_HOST of ["0.0.0.0", "::", "192.168.1.10", "10.0.0.1", "::ffff:0.0.0.0"]) {
    assert.throws(() => resolveListenHost({ NODE_ENV: "development", API_BIND_HOST }), /must bind/);
    assert.throws(() => resolveListenHost({ NODE_ENV: "test", API_BIND_HOST }), /must bind/);
  }
});
test("local APIs accept explicit IPv4 and IPv6 loopback", () => {
  for (const API_BIND_HOST of ["127.0.0.1", "::1"]) {
    assert.equal(resolveListenHost({ NODE_ENV: "development", API_BIND_HOST }), API_BIND_HOST);
  }
});
test("binding input rejects DNS names, URLs, whitespace and non-strings", () => {
  for (const API_BIND_HOST of ["localhost", "https://127.0.0.1", "127.0.0.1:2024", " 127.0.0.1", "127.0.0.1\n", 123, null]) {
    assert.throws(() => resolveListenHost({ NODE_ENV: "production", API_BIND_HOST }), /must be an IPv4 or IPv6/);
  }
});
test("the resolved local address creates an actual loopback-only HTTP listener", async () => {
  const server = createServer((_req, res) => res.end("ready"));
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen({ port: 0, host: resolveListenHost({ NODE_ENV: "development" }) }, resolve);
    });
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    assert.equal(address.address, "127.0.0.1");
    const response = await fetch(`http://127.0.0.1:${address.port}`, { signal: AbortSignal.timeout(3000) });
    assert.equal(await response.text(), "ready");
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

// Exercise the real startup wiring while replacing only external dependencies.
function startupHarness(env: NodeJS.ProcessEnv, hello: { setName?: string; msg?: string } = {}) {
  const { readFileSync }: typeof import("node:fs") = require("node:fs");
  const { runInNewContext }: typeof import("node:vm") = require("node:vm");
  type Bind = { port: number; host?: string };
  const state: { databaseCalls: number; options: Bind | null } = { databaseCalls: 0, options: null };
  const workers = { started: 0, stopped: 0 };
  const http = { once() {}, listen(options: Bind, ready: () => void) { state.options = options; ready(); }, close(done: () => void) { done(); } };
  const imports: Record<string, unknown> = {
    dotenv: { config() {} },
    mongoose: { connection: { db: { admin: () => ({ command: async () => hello }) } }, disconnect: async () => {} },
    "node:http": { createServer: () => http },
    "./Config/DataBase": async () => { state.databaseCalls++; },
    "./app": { createApp: async () => ({ app: () => {}, server: { stop: async () => {} } }) },
    "./Security/listenAddress": { resolveListenHost },
    "./Security/paymentPolicy": { paymentPolicy() {} },
    "./Services/replenishmentWorker": { startReplenishments() {
      workers.started++;
      return async () => { workers.stopped++; };
    } },
    "./Services/mailTransport": { createMailTransport: () => null },
  };
  const module: { exports: Partial<typeof import("../server")> } = { exports: {} };
  runInNewContext(readFileSync(require.resolve("../server.js"), "utf8"), {
    module, exports: module.exports,
    require: (name: string) => {
      if (name.startsWith("./Model/")) return { init: async () => {} };
      if (!Object.hasOwn(imports, name)) throw new Error("Unexpected startup dependency");
      return imports[name];
    },
    process: { stdout: { write() {} }, env: { JWT_SECRET: "x".repeat(64), PAYMENTS_ENABLED: "false", ...env }, once() {} },
    console: { log() {} }, setInterval, clearInterval,
  });
  assert.ok(module.exports.startServer);
  return { state, workers, start: module.exports.startServer };
}
test("real server startup applies the local binding and preserves hosted defaults", async () => {
  for (const [NODE_ENV, expected] of [["development", "127.0.0.1"], ["test", "127.0.0.1"], ["production", undefined]]) {
    const { state, start } = startupHarness({ NODE_ENV });
    const instance = await start();
    assert.equal(state.databaseCalls, 1);
    assert.ok(state.options);
    assert.equal(state.options.port, 2024);
    assert.equal(state.options.host, expected);
    await instance.stop();
  }
});
test("real server rejects unsafe development binding before connecting to MongoDB", async () => {
  const { state, start } = startupHarness({ NODE_ENV: "development", API_BIND_HOST: "0.0.0.0" });
  await assert.rejects(start(), /must bind/);
  assert.equal(state.databaseCalls, 0);
  assert.equal(state.options, null);
});

test("replenishment runs only with transaction support and shuts down with the server", async () => {
  for (const hello of [{}, { setName: "rs0" }, { msg: "isdbgrid" }]) {
    const { start, workers } = startupHarness({ NODE_ENV: "test" }, hello);
    const instance = await start();
    const expected = Object.keys(hello).length;
    assert.equal(workers.started, expected);
    assert.equal(workers.stopped, 0);
    await instance.stop();
    assert.equal(workers.stopped, expected);
  }
});
