"use strict";

// First-run local developer bootstrap. Never deploy as a public endpoint.
// The only supported target is the isolated, loopback highstyle_dev database.
const path = require("node:path");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const LOCAL_MONGODB_URI = "mongodb://127.0.0.1:27018/highstyle_dev?replicaSet=rs0";
const BOOTSTRAP_MARKER = "highstyle-first-admin-v1";
const COMPANY_NAME = "HighStyle Local Development";

// Exact API checkPermission(module, name) pairs, plus module names used by the
// admin sidebar for navigation. These permissions exist ONLY in the local DB.
const PERMISSION_MATRIX = Object.freeze({
  Dashboard: ["View Dashboard"],
  Products: ["Add Products", "Edit Products", "Delete Products"],
  Category: ["Add Category", "Edit Category", "Delete Category"],
  Sales: ["View Sales"],
  Coupons: ["Add Coupons", "Edit Coupons", "Delete Coupons"],
  Pages: ["Add Pages", "Edit Pages", "Delete Pages"],
  Media: ["Manage Media"],
  Menus: ["Add Menus", "Edit Menus", "Delete Menus"],
  Users: ["Add Users", "Edit Users", "Delete Users"],
  Vendors: ["Add Vendors", "Edit Vendors", "Delete Vendors"],
  Localization: ["View Localization"],
  Reports: ["View Reports"],
  Settings: ["View Settings"],
  Invoice: ["View Invoice"],
  "Log Out": ["Sign Out"],
});

function checkLocalEnvironment(env) {
  if (
    env.NODE_ENV !== "development" ||
    env.APP_ENV !== "development" ||
    env.PAYMENTS_ENABLED !== "false" ||
    env.STRIPE_MODE !== "test" ||
    env.LIVE_PAYMENTS_APPROVED !== "false" ||
    env.MONGODB_ATLAS !== LOCAL_MONGODB_URI
  ) {
    throw new Error(
      "Local-admin bootstrap is restricted to the isolated highstyle_dev replica set on 127.0.0.1:27018 with payments disabled.",
    );
  }
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) {
    throw new Error("A local JWT_SECRET from setup:local is required.");
  }
}

function parseInput(source) {
  if (Buffer.byteLength(source, "utf8") > 4096) throw new Error("Input is too large.");
  let data;
  try {
    data = JSON.parse(source);
  } catch {
    throw new Error("Expected an email/password JSON object on standard input.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Expected an email/password JSON object.");
  }
  const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
  const password = data.password;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new Error("Provide a valid email address.");
  }
  const bytes = typeof password === "string" ? Buffer.byteLength(password, "utf8") : 0;
  if (typeof password !== "string" || password.length < 14 || bytes > 72 ||
      /[\x00-\x1f\x7f]/.test(password)) {
    throw new Error("Use a new password with at least 14 characters and at most 72 UTF-8 bytes.");
  }
  return { email, password };
}

async function readStdin() {
  let data = "";
  for await (const chunk of process.stdin) {
    data += chunk;
    if (Buffer.byteLength(data, "utf8") > 4096) throw new Error("Input is too large.");
  }
  return data;
}

async function bootstrapLocalAdmin(input, env = process.env) {
  checkLocalEnvironment(env);
  const { email, password } = parseInput(input);
  const hashed = await bcrypt.hash(password, 12);

  const Company = require("../Model/companyModel");
  const User = require("../Model/userModel");
  const Permission = require("../Model/permissionModel");
  await mongoose.connect(env.MONGODB_ATLAS, { serverSelectionTimeoutMS: 10000 });
  let session;
  try {
    if (mongoose.connection.name !== "highstyle_dev") {
      throw new Error("Connected database is not highstyle_dev.");
    }
    await Promise.all([Company.init(), User.init(), Permission.init()]);
    session = await mongoose.startSession();
    await session.withTransaction(async () => {
      // Fail closed on any existing staff account, not just an existing Admin.
      // Protects against silently taking over a populated local database.
      if ((await User.countDocuments({}).session(session)) !== 0) {
        throw new Error("Local users already exist. Bootstrap is first-user-only; no account was changed.");
      }
      // Unique _id, within the transaction: concurrent/repeated first-run
      // attempts must not create another administrator.
      await mongoose.connection.db.collection("local_bootstrap_guards").insertOne(
        { _id: BOOTSTRAP_MARKER, createdAt: new Date() },
        { session },
      );
      const company = await Company.findOneAndUpdate(
        { name: COMPANY_NAME },
        { $setOnInsert: { name: COMPANY_NAME } },
        { upsert: true, new: true, session, setDefaultsOnInsert: true },
      );
      const permissionIds = [];
      for (const [module, names] of Object.entries(PERMISSION_MATRIX)) {
        for (const name of names) {
          const permission = await Permission.findOneAndUpdate(
            { module, name },
            { $setOnInsert: {
              module, name, description: "Local development administrator permission",
            } },
            { upsert: true, new: true, session, setDefaultsOnInsert: true },
          );
          permissionIds.push(permission._id);
        }
      }
      await User.create([{
        firstname: "Local",
        lastname: "Administrator",
        email,
        password: hashed,
        company: company._id,
        role: "Admin",
        permissions: permissionIds,
        authVersion: 0,
      }], { session });
    }, {
      readConcern: { level: "snapshot" },
      writeConcern: { w: "majority" },
    });
  } finally {
    if (session) await session.endSession();
    await mongoose.disconnect();
  }
}

async function main() {
  const dotenv = require("dotenv");
  dotenv.config({ path: path.resolve(__dirname, "../.env"), quiet: true });
  // Reject wrong environment before asking MongoDB for any information.
  checkLocalEnvironment(process.env);
  await bootstrapLocalAdmin(await readStdin());
  console.log("Created the first local development Admin. Sign in with the email/password you chose; no credentials were printed.");
}

if (require.main === module) {
  main().catch(error => {
    // All errors are authored and redacted. Do not output Mongo URI, tokens,
    // input JSON, passwords, stack traces or raw database driver diagnostics.
    const expected = [
      "Local-admin bootstrap is restricted",
      "A local JWT_SECRET",
      "Input is too large",
      "Expected an email/password",
      "Provide a valid email",
      "Use a new password",
      "Connected database",
      "Local users already exist",
    ];
    const safe = expected.some(prefix => error.message?.startsWith(prefix));
    console.error(safe ? error.message : "Local admin bootstrap could not complete; verify isolated MongoDB health and that no admin bootstrap has already run.");
    process.exitCode = 1;
  });
}
module.exports = {
  LOCAL_MONGODB_URI, PERMISSION_MATRIX, checkLocalEnvironment, parseInput, bootstrapLocalAdmin,
};
