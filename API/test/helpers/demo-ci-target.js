"use strict";
const CI_URI = "mongodb://127.0.0.1:27017/highstyle_ci?replicaSet=rs0";
const DEMO_URI = "mongodb://127.0.0.1:27017/highstyle_dev?replicaSet=rs0";

// This suite must never reset a developer's existing highstyle_dev database.
// A second guard in the integration test requires an empty database and a lease.
function demoCiTarget(env) {
  if (env.GITHUB_ACTIONS !== "true" || env.CI !== "true" || env.RUN_DB_TESTS !== "true") return null;
  if (env.MONGODB_TEST_URI !== CI_URI) throw new Error("Demo integration requires the exact disposable CI replica set");
  return DEMO_URI;
}
module.exports = { demoCiTarget, CI_URI, DEMO_URI };
