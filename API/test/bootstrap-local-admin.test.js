"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, readdirSync } = require("node:fs");
const path = require("node:path");
const {
  LOCAL_MONGODB_URI, PERMISSION_MATRIX, checkLocalEnvironment,
  parseInput, bootstrapLocalAdmin,
} = require("../scripts/bootstrap-local-admin");

const validEnv = Object.freeze({
  NODE_ENV: "development",
  APP_ENV: "development",
  PAYMENTS_ENABLED: "false",
  STRIPE_MODE: "test",
  LIVE_PAYMENTS_APPROVED: "false",
  MONGODB_ATLAS: LOCAL_MONGODB_URI,
  JWT_SECRET: "bootstrap-unit-test-only-strong-local-secret",
});

test("restricted bootstrap accepts only exact isolated local database with payments off", () => {
  assert.doesNotThrow(() => checkLocalEnvironment(validEnv));
  for (const change of [
    { NODE_ENV: "production" },
    { APP_ENV: "staging" },
    { PAYMENTS_ENABLED: "true" },
    { STRIPE_MODE: "live" },
    { LIVE_PAYMENTS_APPROVED: "true" },
    { MONGODB_ATLAS: "mongodb://127.0.0.1:27017/highstyle_dev?replicaSet=rs0" },
    { MONGODB_ATLAS: "mongodb://127.0.0.1:27018/highstyle_production?replicaSet=rs0" },
    { MONGODB_ATLAS: "mongodb+srv://example.mongodb.net/highstyle_dev" },
    { MONGODB_ATLAS: "mongodb://user:pass@127.0.0.1:27018/highstyle_dev?replicaSet=rs0" },
    { JWT_SECRET: "short" },
  ]) {
    assert.throws(() => checkLocalEnvironment({ ...validEnv, ...change }), {
      name: "Error",
    });
  }
});

test("bootstrap requires user-provided strong credentials without any defaults", () => {
  const clean = parseInput(JSON.stringify({
    email: "  Dev.Admin@Example.Invalid  ",
    password: "my-unique-local-admin-password-2026",
  }));
  assert.equal(clean.email, "dev.admin@example.invalid");
  assert.notEqual(clean.password, undefined);
  for (const input of [
    "", "not JSON", "{}", "[]",
    JSON.stringify({ email: "bad", password: "good-but-long-password" }),
    JSON.stringify({ email: "admin@example.invalid", password: "short" }),
    JSON.stringify({ email: "admin@example.invalid", password: "long-password\n" }),
    JSON.stringify({ email: "admin@example.invalid", password: "😀".repeat(25) }),
    " ".repeat(4097),
  ]) assert.throws(() => parseInput(input));
});

test("bootstrap refuses remote or production configuration before connecting", async () => {
  await assert.rejects(
    bootstrapLocalAdmin(JSON.stringify({ email: "dev@example.invalid", password: "long-local-password-2026" }),
      { ...validEnv, APP_ENV: "production" }),
    /restricted to the isolated highstyle_dev/,
  );
});

test("local Admin gets all GraphQL checkPermission pairs and sidebar entry modules", () => {
  const resolverDir = path.resolve(__dirname, "../GraphQL/Resolver");
  const source = readdirSync(resolverDir)
    .filter(file => file.endsWith(".js"))
    .map(file => readFileSync(path.resolve(resolverDir, file), "utf8"))
    .join("\n");
  const pairs = [...source.matchAll(/checkPermission\(\{\s*module:\s*["']([^"']+)["'],\s*name:\s*["']([^"']+)["']/g)];
  assert.ok(pairs.length >= 10);
  for (const [, module, name] of pairs) {
    assert.ok(PERMISSION_MATRIX[module]?.includes(name), `Missing ${module}/${name}`);
  }
  for (const module of [
    "Dashboard", "Products", "Sales", "Coupons", "Pages", "Media",
    "Menus", "Users", "Vendors", "Localization", "Reports",
    "Settings", "Invoice", "Log Out",
  ]) {
    assert.ok(PERMISSION_MATRIX[module]?.length, `Missing sidebar ${module}`);
  }
});
