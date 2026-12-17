// First-run local developer bootstrap. Never deploy as a public endpoint.
// The only supported target is the isolated, loopback highstyle_dev database.
import path = require("node:path");
import { config } from "dotenv";
import Company = require("../Model/companyModel");
import User = require("../Model/userModel");
import Permission = require("../Model/permissionModel");
import mongoose = require("mongoose");
import bcrypt = require("bcryptjs");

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

function checkLocalEnvironment(env: NodeJS.ProcessEnv) {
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

function parseInput(source: string) {
  if (Buffer.byteLength(source, "utf8") > 4096) throw new Error("Input is too large.");
  let data: unknown;
  try {
    data = JSON.parse(source);
  } catch {
    throw new Error("Expected an email/password JSON object on standard input.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data) || !("email" in data) || !("password" in data)) {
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

export async function provisionPermissions(session: mongoose.ClientSession) {
  const ids: mongoose.Types.ObjectId[] = [];
  for (const [module, names] of Object.entries(PERMISSION_MATRIX)) {
    for (const name of names) {
      const row = await Permission.findOneAndUpdate(
        { module, name }, { $setOnInsert: { module, name, description: "Local development administrator permission" } },
        { upsert: true, returnDocument: "after", session, setDefaultsOnInsert: true },
      );
      ids.push(row._id);
    }
  }
  return ids;
}

async function bootstrapLocalAdmin(input: string, env: NodeJS.ProcessEnv = process.env) {
  checkLocalEnvironment(env);
  const { email, password } = parseInput(input);
  const hashed = await bcrypt.hash(password, 12);

  await mongoose.connect(LOCAL_MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  try {
    const db = mongoose.connection.db;
    if (!db || mongoose.connection.name !== "highstyle_dev") {
      throw new Error("Connected database is not highstyle_dev.");
    }
    await Promise.all([Company.init(), User.init(), Permission.init()]);
    await mongoose.connection.transaction(async session => {
      // Fail closed on existing staff account, not just an existing Admin.
      // Protects against silently taking over a populated local database.
      if (await User.exists({}).session(session)) {
        throw new Error("Local users already exist. Bootstrap is first-user-only; no account was changed.");
      }
      // Unique _id, within the transaction: concurrent/repeated first-run
      // attempts must not create another administrator.
      await db.collection<{ _id: string; createdAt: Date }>("local_bootstrap_guards").insertOne(
        { _id: BOOTSTRAP_MARKER, createdAt: new Date() },
        { session },
      );
      const company = await Company.findOneAndUpdate(
        { name: COMPANY_NAME },
        { $setOnInsert: { name: COMPANY_NAME } },
        { upsert: true, returnDocument: "after", session, setDefaultsOnInsert: true },
      );
      const permissionIds = await provisionPermissions(session);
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
    await mongoose.disconnect();
  }
}

async function main() {
  config({ path: path.resolve(__dirname, "../../.env"), quiet: true });
  // Reject wrong environment before asking MongoDB for information.
  checkLocalEnvironment(process.env);
  await bootstrapLocalAdmin(await readStdin());
  process.stdout.write("Created the first local development Admin. Sign in with the email/password you chose. No credentials were printed.\n");
}

if (require.main === module) {
  main().catch((error: unknown) => {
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
    const safe = error instanceof Error && expected.some(prefix => error.message.startsWith(prefix));
    console.error(safe ? error.message : "Local admin bootstrap could not complete; verify isolated MongoDB health and that no admin bootstrap has already run.");
    process.exitCode = 1;
  });
}
export {
  LOCAL_MONGODB_URI, PERMISSION_MATRIX, checkLocalEnvironment, parseInput, bootstrapLocalAdmin,
};
