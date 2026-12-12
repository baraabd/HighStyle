"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { resolveListenHost } = require("../Security/listenAddress");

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
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen({ port: 0, host: resolveListenHost({ NODE_ENV: "development" }) }, resolve);
    });
    assert.equal(server.address().address, "127.0.0.1");
    const response = await fetch(`http://127.0.0.1:${server.address().port}`, { signal: AbortSignal.timeout(3000) });
    assert.equal(await response.text(), "ready");
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

// Exercise the real startup wiring while replacing only external dependencies.
function startupHarness(env) {
  const { readFileSync } = require("node:fs");
  const { runInNewContext } = require("node:vm");
  const state = { databaseCalls: 0, options: null };
  const http = { once() {}, listen(options, ready) { state.options = options; ready(); }, close(done) { done(); } };
  const imports = {
    dotenv: { config() {} },
    mongoose: { connection: { db: { admin: () => ({ command: async () => ({}) }) } }, disconnect: async () => {} },
    "node:http": { createServer: () => http },
    "./Config/DataBase": async () => { state.databaseCalls++; },
    "./app": { createApp: async () => ({ app: () => {}, server: { stop: async () => {} } }) },
    "./Security/listenAddress": { resolveListenHost },
    "./Security/paymentPolicy": { paymentPolicy() {} },
    "./Services/mailTransport": { createMailTransport: () => null },
  };
  const module = { exports: {} };
  runInNewContext(readFileSync(require.resolve("../server.js"), "utf8"), {
    module,
    require: name => {
      if (name.startsWith("./Model/")) return { init: async () => {} };
      if (!Object.hasOwn(imports, name)) throw new Error("Unexpected startup dependency");
      return imports[name];
    },
    process: { env: { JWT_SECRET: "x".repeat(64), PAYMENTS_ENABLED: "false", ...env }, once() {} },
    console: { log() {} }, setInterval, clearInterval,
  });
  return { state, start: module.exports.startServer };
}
test("real server startup applies the local binding and preserves hosted defaults", async () => {
  for (const [NODE_ENV, expected] of [["development", "127.0.0.1"], ["test", "127.0.0.1"], ["production", undefined]]) {
    const { state, start } = startupHarness({ NODE_ENV });
    const instance = await start();
    assert.equal(state.databaseCalls, 1);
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
