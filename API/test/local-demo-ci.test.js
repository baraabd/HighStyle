"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { demoCiTarget, CI_URI, DEMO_URI } = require("./helpers/demo-ci-target");
const env = { GITHUB_ACTIONS: "true", CI: "true", RUN_DB_TESTS: "true", MONGODB_TEST_URI: CI_URI };

test("demo integration is opt-in and limited to the existing GitHub CI profile", () => {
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
