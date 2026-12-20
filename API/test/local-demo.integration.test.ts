import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify, parseEnv } from "node:util";
import { randomBytes, randomUUID } from "node:crypto";
import { assertTestServer, demoCiTarget } from "../shared/demo-ci-target.js";
const target = demoCiTarget(process.env);
const exec = promisify(execFile);

// Require either the GitHub runner or a verified, locally launched test process.
test("real local-demo CLI: seed, login, scoped catalog, replay, rotation and rollback", {
  skip: target ? false : "Requires the isolated test runner or the GitHub Actions replica set",
  timeout: 120000,
}, async t => {
  const mongoose: typeof import("mongoose") = require("mongoose");
  const bcrypt: typeof import("bcryptjs") = require("bcryptjs");
  const { DEMO_EMAIL, DEMO_MARKER, makeFixtures }: typeof import("../scripts/local-demo-fixtures") = require("../scripts/local-demo-fixtures");
  assert.ok(target);
  const apiRoot = path.resolve(__dirname, "../..");
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "highstyle-demo-ci-"));
  const sandboxApi = path.join(temp, "API");
  const leaseId = randomUUID();
  const env = {
    NODE_ENV: "development", APP_ENV: "development", PAYMENTS_ENABLED: "false",
    STRIPE_MODE: "test", LIVE_PAYMENTS_APPROVED: "false", MONGODB_ATLAS: target,
    JWT_SECRET: randomBytes(48).toString("hex"), MAISON_PRODUCT_AI_ENABLED: "false",
    OPENAI_API_KEY: "", STRIPE_SECRET_KEY: "", STRIPE_WEBHOOK_SECRET: "",
  };
  let owned = false;
  let db: typeof mongoose.connection.db;
  try {
    await mongoose.connect(target, { directConnection: true, serverSelectionTimeoutMS: 10000, autoIndex: false, autoCreate: false });
    db = mongoose.connection.db;
    assert.ok(db);
    await assertTestServer(db.admin(), process.env);
    const hello = await db.admin().command({ hello: 1 });
    assert.equal(hello.setName, "rs0");
    assert.equal(hello.isWritablePrimary, true);
    assert.deepEqual(hello.hosts, ["127.0.0.1:27017"]);
    assert.equal((await db.listCollections({}, { nameOnly: true }).toArray()).length, 0,
      "Refusing to modify a pre-existing highstyle_dev database, even in CI");
    await db.collection<{ _id: string; owner: string }>("highstyle_ci_lease").insertOne({ _id: "demo-readiness", owner: leaseId });
    owned = true;
    fs.mkdirSync(sandboxApi, { recursive: true });
    for (const directory of ["scripts", "shared", "Domain", "Model", "Utilities", "Security", "Services", "GraphQL", "Gulf"]) {
      fs.cpSync(path.join(apiRoot, "dist", directory), path.join(sandboxApi, "dist", directory), { recursive: true });
    }
    fs.symlinkSync(path.join(apiRoot, "node_modules"), path.join(sandboxApi, "node_modules"), process.platform === "win32" ? "junction" : "dir");
    const photoRelative = "frontend/public/assets/images/pro3";
    fs.mkdirSync(path.join(temp, photoRelative), { recursive: true });
    for (const filename of new Set(makeFixtures().map(item => item.sourceFile))) {
      fs.copyFileSync(path.resolve(apiRoot, "..", photoRelative, filename), path.join(temp, photoRelative, filename));
    }
    const envFile = path.join(sandboxApi, ".env");
    const originalEnv = Object.entries(env).map(([key, value]) => `${key}=${value}`).join("\n") + "\n";
    fs.writeFileSync(envFile, originalEnv, { mode: 0o600 });
    async function runSeed(reset = false, succeeds = true) {
      const args = [path.join(sandboxApi, "dist/scripts/seed-local-demo.js"), "--confirm-local-demo"];
      if (reset) args.push("--reset-password");
      let code = 0, stdout = "";
      try {
        ({ stdout } = await exec(process.execPath, args, { cwd: sandboxApi, env: { ...process.env, ...env }, timeout: 30000, maxBuffer: 1024 * 1024 }));
      } catch (error) {
        assert.ok(error instanceof Error && "code" in error && typeof error.code === "number" && "stdout" in error);
        code = error.code;
        stdout = String(error.stdout || "");
      }
      assert.equal(code, succeeds ? 0 : 1, "Local demo CLI returned an unexpected exit status; output withheld");
      const password = stdout.match(/Local password \(shown once; store privately\): ([^\r\n]+)/)?.[1];
      if (!succeeds) assert.ok(!password, "Failed seed must not print credentials");
      return { stdout, password };
    }
    const first = await runSeed();
    assert.ok(first.password && first.password.length >= 14, "First seed must return a generated password");
    assert.ok(/50 created, 0 preserved/.test(first.stdout), "Expected 50 created products; output withheld");
    Object.assign(process.env, env, { PLATFORM_ADMIN_IDS: parseEnv(fs.readFileSync(envFile, "utf8")).PLATFORM_ADMIN_IDS });
    const User: typeof import("../Model/userModel") = require("../Model/userModel");
    const Company: typeof import("../Model/companyModel") = require("../Model/companyModel");
    const Permission: typeof import("../Model/permissionModel") = require("../Model/permissionModel");
    const Product: typeof import("../Model/physicalProductModel") = require("../Model/physicalProductModel");
    const { authenticateUser }: typeof import("../Utilities/authUtils") = require("../Utilities/authUtils");
    const { requirePlatformAdmin }: typeof import("../Security/access") = require("../Security/access");
    const { listCatalog }: typeof import("../Services/catalogListing") = require("../Services/catalogListing");
    const userResolver: typeof import("../GraphQL/Resolver/userResolver") = require("../GraphQL/Resolver/userResolver");
    const admin = await User.findOne({ email: DEMO_EMAIL }).orFail().populate("permissions");
    assert.ok(admin); assert.equal(admin.role, "Admin"); assert.ok(admin.permissions.length >= 20);
    assert.equal(await Permission.countDocuments(), admin.permissions.length);
    assert.equal(await User.countDocuments(), 1); assert.equal(await Company.countDocuments(), 1);
    assert.equal(await Product.countDocuments({ company: admin.company }), 50);
    assert.equal(await bcrypt.compare(first.password, admin.password), true);
    const photos = fs.readdirSync(path.join(sandboxApi, "uploads", DEMO_MARKER));
    assert.equal(photos.length, 50);
    for (const fixture of makeFixtures()) {
      assert.deepEqual(fs.readFileSync(path.join(sandboxApi, "uploads", DEMO_MARKER, fixture.SKU + ".jpg")), fs.readFileSync(path.join(temp, photoRelative, fixture.sourceFile)));
    }
    t.diagnostic("Created one bcrypt-protected admin, its permissions, 50 products and 50 copied image files");
    const cookies: unknown[][] = [];
    const login = await userResolver.Mutation.login(null, { email: DEMO_EMAIL, password: first.password, rememberMe: false }, { res: { cookie: (...args: unknown[]) => cookies.push(args) } });
    assert.ok(login.token); assert.equal(cookies[0][0], "hs_staff_token");
    const context = await authenticateUser(login.token);
    assert.equal(context.principalType, "staff"); assert.equal(context.userId, String(admin._id));
    assert.doesNotThrow(() => requirePlatformAdmin(context));
    const catalog = await listCatalog(Product, { pagination: { page: 1, limit: 100 } }, true, admin.company);
    assert.equal(catalog.total, 50); assert.equal(catalog.products.length, 50);
    const foreign = await Company.create({ name: "CI isolation sentinel" });
    assert.equal((await listCatalog(Product, {}, true, foreign._id)).total, 0);
    t.diagnostic("Real login resolver and token authentication succeeded; company-scoped catalog isolation passed");
    const sample = await Product.findOne({ SKU: makeFixtures()[0].SKU }).orFail();
    await Product.updateOne({ _id: sample._id }, { $set: { price: 123.45, stockQuantity: 99 } });
    const configured = fs.readFileSync(envFile, "utf8");
    const replay = await runSeed();
    assert.ok(!replay.password, "Replay must preserve the password");
    assert.ok(/0 created, 50 preserved/.test(replay.stdout), "Expected all 50 products to be preserved; output withheld");
    assert.equal((await User.findById(admin._id).orFail()).password, admin.password);
    assert.equal(await Product.countDocuments(), 50);
    assert.equal((await Product.findById(sample._id).orFail()).stockQuantity, 99);
    assert.equal((await Product.findById(sample._id).orFail()).price, 123.45);
    assert.equal(fs.readFileSync(envFile, "utf8"), configured);
    t.diagnostic("Replay preserved credentials, edited price/stock, configuration, and product count");
    const rotated = await runSeed(true);
    assert.ok(rotated.password && rotated.password !== first.password);
    const updated = await User.findById(admin._id).orFail();
    assert.equal(updated.authVersion, (admin.authVersion || 0) + 1);
    assert.equal(await bcrypt.compare(first.password, updated.password), false);
    assert.equal(await bcrypt.compare(rotated.password, updated.password), true);
    assert.equal((await authenticateUser(login.token)).userId, null);
    const renewed = await userResolver.Mutation.login(null, { email: DEMO_EMAIL, password: rotated.password, rememberMe: false }, { res: { cookie() {} } });
    assert.equal((await authenticateUser(renewed.token)).userId, String(admin._id));
    t.diagnostic("Explicit password rotation invalidated the previous password/token and permitted a new login");
    fs.writeFileSync(envFile, configured.replace("NODE_ENV=development", "NODE_ENV=production"));
    await runSeed(false, false); assert.equal(await Product.countDocuments(), 50);
    fs.writeFileSync(envFile, configured);
    const marker = await db.collection<{ _id: string }>("local_demo_guards").findOne({ _id: DEMO_MARKER });
    assert.ok(marker);
    await db.collection<{ _id: string }>("local_demo_guards").deleteOne({ _id: DEMO_MARKER });
    await runSeed(false, false);
    assert.equal((await User.findById(admin._id).orFail()).password, updated.password);
    assert.equal(await User.countDocuments(), 1); assert.equal(await Company.countDocuments(), 2);
    await db.collection<{ _id: string }>("local_demo_guards").insertOne(marker);
    t.diagnostic("Production configuration and unmarked existing admin takeover were independently rejected");
    const lastSku = makeFixtures().at(-1)?.SKU;
    assert.ok(lastSku);
    await Product.deleteOne({ SKU: lastSku, company: admin.company });
    await Product.create({ title: "CI foreign product", SKU: lastSku, price: 10, stockQuantity: 1, company: foreign._id, status: "Available", images: [] });
    await runSeed(true, false);
    const afterConflict = await User.findById(admin._id).orFail();
    assert.equal(afterConflict.password, updated.password); assert.equal(afterConflict.authVersion, updated.authVersion);
    assert.equal(String((await Product.findOne({ SKU: lastSku }).orFail()).company), String(foreign._id));
    assert.equal(await Product.countDocuments(), 50); assert.equal(fs.readFileSync(envFile, "utf8"), configured);
    t.diagnostic("Cross-company SKU collision aborted the transaction without changing credentials or foreign data");
  } finally {
    try {
      if (owned && db) await assertTestServer(db.admin(), process.env);
      if (owned && db && (await db.collection<{ _id: string; owner: string }>("highstyle_ci_lease").findOne({ _id: "demo-readiness" }))?.owner === leaseId) await db.dropDatabase();
    } finally { await mongoose.disconnect(); fs.rmSync(temp, { recursive: true, force: true }); }
  }
});
