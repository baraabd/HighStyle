import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { assertTestServer, browserUri, demoCiTarget, CI_URI, DEMO_URI, isolatedEnvironment, ownerFile } from "../shared/demo-ci-target.js";
const env = { GITHUB_ACTIONS: "true", CI: "true", RUN_DB_TESTS: "true", MONGODB_TEST_URI: CI_URI };

test("shared TypeScript sources and compiled modules have explicit Node formats", () => {
  const api = join(__dirname, "../..");
  for (const name of ["catalogMoney", "demo-ci-target"]) {
    const source = pathToFileURL(join(api, "shared", name + ".ts")).href;
    const compiled = join(api, "dist/shared", name + ".js");
    const child = spawnSync(process.execPath, [
      "--experimental-strip-types", "--import", source, "--require", compiled, "-",
    ], { input: "", encoding: "utf8", env: isolatedEnvironment(process.env) });
    assert.equal(child.status, 0, child.stderr);
    assert.doesNotMatch(child.stderr, /MODULE_TYPELESS_PACKAGE_JSON|Reparsing as ES module/);
  }
});

test("isolated children inherit only tool paths and safe system settings", () => {
  const profile = isolatedEnvironment({
    ...env, BG_API_TOKEN: "private", GULF_RATE_SA: "private", GULF_TRACKING_ENABLED: "true",
    BG_OTHER: "private", SMTP_HOST: "smtp.invalid", USER_EMAIL_PASSWORD: "private",
    STRIPE_MODE: "live", NODE_OPTIONS: "--import=foreign", NEXT_PUBLIC_CHECKOUT_ENABLED: "true",
    NEXT_PUBLIC_MERCHANT_ORIGIN: "https://foreign.invalid", MONGODB_ATLAS: "mongodb://foreign.invalid", CHROME_BIN: "/path/to/chrome",
  });
  for (const key of ["GITHUB_ACTIONS", "CI", "GULF_RATE_SA", "BG_OTHER", "NODE_OPTIONS"]) assert.equal(profile[key], undefined);
  for (const key of ["BG_API_TOKEN", "SMTP_HOST", "USER_EMAIL_PASSWORD", "TAP_SECRET_KEY"]) assert.equal(profile[key], "");
  for (const key of ["GULF_ENABLED", "GULF_TRACKING_ENABLED", "NEXT_PUBLIC_CHECKOUT_ENABLED"]) assert.equal(profile[key], "false");
  assert.equal(profile.MONGODB_ATLAS, CI_URI);
  assert.equal(profile.STRIPE_MODE, "test");
  assert.equal(profile.NEXT_PUBLIC_MERCHANT_ORIGIN, "http://localhost:3001");
  assert.equal(profile.CHROME_BIN, "/path/to/chrome");
});

test("ordinary opt-in cannot unlock demo integration outside the GitHub CI profile", () => {
  assert.equal(demoCiTarget({}), null);
  assert.equal(demoCiTarget(env), DEMO_URI);
  for (const key of ["GITHUB_ACTIONS", "CI", "RUN_DB_TESTS"]) {
    for (const value of [undefined, "false", "1"]) assert.equal(demoCiTarget({ ...env, [key]: value }), null);
  }
});
test("demo integration rejects production, remote and alternate database targets", () => {
  for (const MONGODB_TEST_URI of [undefined, DEMO_URI, CI_URI.replace("highstyle_ci", "production"), CI_URI.replace("127.0.0.1", "example.com"), CI_URI.replace("27017", "27018"), CI_URI + "&tls=false"]) {
    assert.throws(() => demoCiTarget({ ...env, MONGODB_TEST_URI }), /exact disposable CI replica set/);
  }
});

test("connected browser keeps the original CI guard and demo additionally requires DB tests", () => {
  const browser = { ...env, RUN_DB_TESTS: undefined };
  assert.equal(demoCiTarget(browser), null);
  assert.equal(demoCiTarget(browser, "browser"), browserUri);
  assert.equal(demoCiTarget({ ...browser, CI: undefined }, "browser"), null);
  assert.throws(() => demoCiTarget({ ...browser, MONGODB_TEST_URI: DEMO_URI }, "browser"), /exact disposable/);
});

test("isolated launcher requires a private temporary marker, exact PID and actual bind options", async t => {
  const path = mkdtempSync(join(realpathSync(tmpdir()), "highstyle-mongo-"));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  const nonce = randomBytes(32).toString("hex");
  const isolated = { HIGHSTYLE_ISOLATED_PATH: path, HIGHSTYLE_ISOLATED_NONCE: nonce, RUN_DB_TESTS: "true", MONGODB_TEST_URI: CI_URI };
  assert.throws(() => demoCiTarget(isolated));
  writeFileSync(join(path, ownerFile), `123\n${nonce}`, { mode: 0o600 });
  for (const patch of [
    { HIGHSTYLE_ISOLATED_PATH: tmpdir() }, { HIGHSTYLE_ISOLATED_NONCE: "0".repeat(64) },
    { RUN_DB_TESTS: "false" }, { MONGODB_TEST_URI: DEMO_URI }, { CI: "true" }, { GITHUB_ACTIONS: "true" },
  ]) assert.throws(() => demoCiTarget({ ...isolated, ...patch }), /Invalid isolated/);
  const parsed = { net: { bindIp: "127.0.0.1", port: 27017 }, replication: { replSet: "rs0" }, storage: { dbPath: path } };
  const server = (pid: number, overrides: Partial<typeof parsed> = {}) => ({
    command: async (request: Record<string, number>) => request.serverStatus ? { pid, version: "8.0.40" } : { parsed: { ...parsed, ...overrides } },
  });
  assert.equal(demoCiTarget(isolated), DEMO_URI);
  assert.equal(await assertTestServer(server(123), isolated), "8.0.40");
  await assertTestServer(server(123), isolated, "browser");
  await assert.rejects(assertTestServer(server(234), isolated), /foreign MongoDB/);
  for (const mismatch of [
    { storage: { dbPath: path + "-other" } }, { net: { bindIp: "0.0.0.0", port: 27017 } },
    { net: { bindIp: "127.0.0.1", port: 27018 } }, { replication: { replSet: "shared" } },
  ]) await assert.rejects(assertTestServer(server(123, mismatch), isolated, "browser"), /foreign MongoDB/);
});
