"use strict";
// This integration test is run only on a disposable MongoDB 7 replica set in CI.
// It creates random, never-printed test credentials in highstyle_dev on port 27018.
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../Model/userModel");
const Permission = require("../Model/permissionModel");
const { requireAdmin, requirePlatformAdmin } = require("../Security/access");
const { bootstrapLocalAdmin, LOCAL_MONGODB_URI } = require("../scripts/bootstrap-local-admin");

async function main() {
  const env = {
    NODE_ENV: "development",
    APP_ENV: "development",
    PAYMENTS_ENABLED: "false",
    STRIPE_MODE: "test",
    LIVE_PAYMENTS_APPROVED: "false",
    MONGODB_ATLAS: LOCAL_MONGODB_URI,
    JWT_SECRET: randomBytes(48).toString("hex"),
  };
  const email = `test-${randomBytes(8).toString("hex")}@example.invalid`;
  const password = randomBytes(30).toString("base64url");
  const input = JSON.stringify({ email, password });
  await bootstrapLocalAdmin(input, env);

  await mongoose.connect(LOCAL_MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  const user = await User.findOne({ email }).populate("company").populate("permissions");
  assert.ok(user, "The initial admin must have been created");
  assert.equal(await User.countDocuments({}), 1);
  assert.equal(user.role, "Admin");
  assert.equal(user.company.name, "HighStyle Local Development");
  assert.notEqual(user.password, password, "Never store raw passwords");
  assert.equal(await bcrypt.compare(password, user.password), true);
  assert.ok(user.permissions.length >= 20, "Bootstrap permissions are missing");
  const context = { userId: user._id.toString(), user, principalType: "staff" };
  assert.equal(requireAdmin(context).role, "Admin");
  assert.throws(() => requirePlatformAdmin(context, ""), { statusCode: 403 });
  assert.equal(await Permission.countDocuments({}), user.permissions.length);
  await mongoose.disconnect();

  // A second attempt must not alter or reset the existing administrator.
  await assert.rejects(bootstrapLocalAdmin(input, env), /first-user-only/);
  await mongoose.connect(LOCAL_MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  assert.equal(await User.countDocuments({}), 1);
  await mongoose.disconnect();
  console.log("PASS: isolated first-admin creation, bcrypt hash, scoped permissions, and replay rejection");
}

main().catch(async error => {
  // Avoid accidentally emitting a Mongo URI, input password or connection string.
  console.error("FAIL: local first-admin integration did not pass; inspect isolated CI MongoDB.");
  await mongoose.disconnect().catch(() => {});
  process.exitCode = 1;
});
