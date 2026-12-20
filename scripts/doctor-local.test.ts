import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { inspectLocal } from "./doctor-local.ts";

type FixtureOptions = {
  pinned?: string;
  locked?: string;
  installed?: string;
  behind?: number;
  apiUp?: boolean;
  branch?: string;
};

function fixture(t: import("node:test").TestContext, options: FixtureOptions = {}) {
  const { pinned = "11.2.0", locked = pinned, installed = locked, behind = 0, apiUp = true, branch = "main" } = options;
  const root = mkdtempSync(resolve(tmpdir(), "highstyle-doctor-"));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  for (const folder of ["API", "backend/node_modules/react-toastify"]) {
    mkdirSync(resolve(root, folder), { recursive: true });
  }
  writeFileSync(resolve(root, "backend/package.json"), JSON.stringify({
    dependencies: { "react-toastify": pinned },
  }));
  writeFileSync(resolve(root, "backend/package-lock.json"), JSON.stringify({
    packages: { "node_modules/react-toastify": { version: locked } },
  }));
  writeFileSync(resolve(root, "backend/node_modules/react-toastify/package.json"),
    JSON.stringify({ version: installed }));
  writeFileSync(resolve(root, "API/.env"),
    "PORT=2024\nPAYMENTS_ENABLED=false\nJWT_SECRET=never-display-this-test-secret\n");
  writeFileSync(resolve(root, "backend/.env.local"),
    "API_ORIGIN=http://127.0.0.1:2024\nNEXT_PUBLIC_GRAPHQL_ENDPOINT=/api/graphql\n");
  const git = (_cwd: string, args: string[]) => {
    if (args[0] === "branch") return branch;
    if (args[0] === "rev-list") return `0\t${behind}`;
    throw new Error("Unrecognized Git probe");
  };
  const request = async (url: string) => {
    if (url.includes("2024") && !apiUp) throw new Error("ECONNREFUSED");
    if (url.includes("/health/ready")) return Response.json({ status: "ready" });
    return new Response(null, { status: 200 });
  };
  return { root, git, request };
}

test("all local versions and services are green", async t => {
  const findings = await inspectLocal(fixture(t));
  assert.equal(findings.filter(item => item.kind === "FAIL").length, 0);
  assert.match(findings.map(item => item.message).join(" "), /browser hydration/);
});

test("old installed toast version is a hard failure even if files are updated", async t => {
  const findings = await inspectLocal(fixture(t, { installed: "9.1.3" }));
  assert.ok(findings.some(item => item.kind === "FAIL" && /version mismatch/.test(item.message)));
});

test("checkout behind origin cannot be mistaken for the latest fix", async t => {
  const findings = await inspectLocal(fixture(t, { behind: 3 }));
  assert.ok(findings.some(item => item.kind === "FAIL" && /behind/.test(item.message)));
});

test("offline API is diagnosed independently of React UI", async t => {
  const findings = await inspectLocal(fixture(t, { apiUp: false }));
  assert.ok(findings.some(item => item.kind === "FAIL" && /GraphQL API readiness/.test(item.message)));
  assert.ok(findings.some(item => item.kind === "PASS" && /Admin login HTML/.test(item.message)));
});

test("local secrets never appear in emitted findings", async t => {
  const findings = await inspectLocal(fixture(t));
  assert.doesNotMatch(JSON.stringify(findings), /never-display-this-test-secret/);
});

test("doctor follows the exact manifest pin and rejects a drifting lock or a range", async t => {
  for (const options of [{ locked: "10.0.5" }, { pinned: "^11.2.0" }, { pinned: "" }]) {
    const findings = await inspectLocal(fixture(t, options));
    assert.ok(findings.some(entry => entry.kind === "FAIL" && /version mismatch/.test(entry.message)));
  }
  const findings = await inspectLocal(fixture(t, { pinned: "11.2.1" }));
  assert.ok(findings.some(entry => entry.kind === "PASS" && entry.message.endsWith("11.2.1")));
});

test("local diagnosis accepts main and the historical development branch but rejects detached HEAD", async t => {
  for (const branch of ["main", "highstyle-staging", ""]) {
    const findings = await inspectLocal(fixture(t, { branch }));
    assert.equal(findings.some(entry => entry.kind === "FAIL"), !branch);
  }
});
