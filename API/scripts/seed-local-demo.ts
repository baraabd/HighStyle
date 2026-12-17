// Explicit CLI only. Never mounted as a route or run on server startup.
import fs = require("node:fs");
import type { Types, ClientSession } from "mongoose";
import { z } from "zod";
import { matchesImage } from "../Utilities/upload";
import path = require("node:path");
import { parseEnv } from "node:util";
import { randomUUID } from "node:crypto";
import { DEMO_EMAIL, DEMO_COMPANY, DEMO_MARKER, makeFixtures, validateLocalEnv, withPlatformAdmin, generatePassword } from "./local-demo-fixtures";
const API_ROOT = path.resolve(__dirname, "../..");
const ENV_FILE = path.join(API_ROOT, ".env");
const SOURCE_DIR = path.resolve(API_ROOT, "../frontend/public/assets/images/pro3");
const UPLOAD_ROOT = path.join(API_ROOT, "uploads");
const PHOTO_DIR = path.join(UPLOAD_ROOT, DEMO_MARKER);
class DemoError extends Error {}
function reject(message: string): never { throw new DemoError(message); }

function readLocalConfiguration() {
  if (!fs.lstatSync(ENV_FILE).isFile()) reject("API/.env must be a regular local file, not a symlink.");
  const source = fs.readFileSync(ENV_FILE, "utf8");
  const env = parseEnv(source);
  try {
    const uri = validateLocalEnv(env);
    withPlatformAdmin(source, "000000000000000000000000");
    return { source, uri };
  } catch (error) {
    reject(error instanceof Error ? error.message : "Invalid local configuration.");
  }
}
type Fixtures = ReturnType<typeof makeFixtures>;
function preparePhotos(fixtures: Fixtures) {
  const photos = new Map<string, Buffer>();
  for (const {sourceFile} of fixtures) {
    if (photos.has(sourceFile)) continue;
    if (!/^\d{1,2}\.jpg$/.test(sourceFile)) reject("Unexpected demo source image name.");
    const source = path.join(SOURCE_DIR, sourceFile);
    if (!fs.existsSync(source) || !fs.lstatSync(source).isFile()) reject("Existing product image missing from checkout: " + sourceFile);
    const bytes = fs.readFileSync(source);
    if (!matchesImage("image/jpeg", bytes) || bytes.length > 8 * 1024 * 1024) reject("Invalid existing product JPEG: " + sourceFile);
    photos.set(sourceFile, bytes);
  }
  return photos;
}
function installPhoto(SKU: string, bytes: Buffer | undefined) {
  if (!bytes) reject("Missing demo photo.");
  if (!/^HS-DEMO-2027-\d{3}$/.test(SKU)) reject("Invalid demo SKU.");
  for (const dir of [UPLOAD_ROOT, PHOTO_DIR]) {
    fs.mkdirSync(dir, {recursive:true});
    if (!fs.lstatSync(dir).isDirectory()) reject("Demo upload directory is not a real directory.");
  }
  const filename = path.join(PHOTO_DIR, SKU + ".jpg");
  try { fs.writeFileSync(filename, bytes, {flag:"wx",mode:0o644}); }
  catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
    if (!fs.lstatSync(filename).isFile() || !matchesImage("image/jpeg", fs.readFileSync(filename))) reject("Existing demo image conflicts with the expected JPEG; it was not changed.");
  }
  return "/uploads/" + DEMO_MARKER + "/" + SKU + ".jpg";
}
function authorizeLocalAdmin(original: string, id: string) {
  if (fs.readFileSync(ENV_FILE, "utf8") !== original) reject("API/.env changed during seeding. Rerun the same command after reviewing it.");
  const next = withPlatformAdmin(original, id);
  if (next === original) return;
  const tmp = ENV_FILE + ".demo-" + randomUUID();
  try { fs.writeFileSync(tmp, next, {flag:"wx",mode:0o600}); fs.renameSync(tmp, ENV_FILE); }
  finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); }
}

type Marker = { _id: string; companyId: Types.ObjectId; adminId: Types.ObjectId; createdAt: Date };

async function seedCatalog(company: Types.ObjectId, fixtures: Fixtures, photos: Map<string, Buffer>, session: ClientSession) {
  const Product: typeof import("../Model/physicalProductModel") = require("../Model/physicalProductModel");
  const Category: typeof import("../Model/categoryModel") = require("../Model/categoryModel");
  const Subcategory: typeof import("../Model/subCategoryModel") = require("../Model/subCategoryModel");
  const existing = await Product.find({ SKU: { $in: fixtures.map(product => product.SKU) } })
    .select("SKU company").session(session).lean();
  if (existing.some(row => !company.equals(row.company))) {
    reject("A reserved demo SKU belongs to another company. No product was overwritten.");
  }
  const preserved = new Set(existing.map(row => row.SKU));
  const categories = new Map<string, Types.ObjectId>();
  const subcategories = new Map<string, Types.ObjectId>();
  const options = { session, upsert: true, returnDocument: "after", runValidators: true } as const;
  const rows = [];
  for (const { category, subcategory, sourceFile, ...product } of fixtures) {
    if (preserved.has(product.SKU)) continue;
    let categoryId = categories.get(category);
    if (!categoryId) {
      const filter = { company, name: category, type: "Physical" } as const;
      const row = await Category.findOneAndUpdate(filter, {
        $setOnInsert: { ...filter, description: "Local sample collection / مجموعة تجريبية محلية" },
      }, options);
      categoryId = row._id;
      categories.set(category, categoryId);
    }
    const key = categoryId + "/" + subcategory;
    let subcategoryId = subcategories.get(key);
    if (!subcategoryId) {
      const filter = { company, category_id: categoryId, name: subcategory, type: "Physical" } as const;
      const row = await Subcategory.findOneAndUpdate(filter, {
        $setOnInsert: { ...filter, description: "Local sample category / فئة تجريبية محلية" },
      }, options);
      subcategoryId = row._id;
      subcategories.set(key, subcategoryId);
    }
    const image = installPhoto(product.SKU, photos.get(sourceFile));
    rows.push({ ...product, company, category: categoryId, subcategory: subcategoryId, images: [image] });
  }
  if (rows.length) await Product.insertMany(rows, { session, ordered: true });
  return { created: rows.length, preserved: preserved.size };
}

const replica = z.object({
  setName: z.literal("rs0"), isWritablePrimary: z.literal(true),
  hosts: z.array(z.string().regex(/^(?:127\.0\.0\.1|localhost):(?:27017|27018)$/)).length(1),
});
async function seed(resetPassword: boolean) {
  const { source, uri } = readLocalConfiguration();
  const fixtures = makeFixtures();
  const photos = preparePhotos(fixtures);
  // Load database dependencies only after the local-only guard.
  const mongoose: typeof import("mongoose") = require("mongoose");
  const bcrypt: typeof import("bcryptjs") = require("bcryptjs");
  const { provisionPermissions }: typeof import("./bootstrap-local-admin") = require("./bootstrap-local-admin");
  const Company: typeof import("../Model/companyModel") = require("../Model/companyModel");
  const User: typeof import("../Model/userModel") = require("../Model/userModel");
  const Permission: typeof import("../Model/permissionModel") = require("../Model/permissionModel");
  const Category: typeof import("../Model/categoryModel") = require("../Model/categoryModel");
  const Subcategory: typeof import("../Model/subCategoryModel") = require("../Model/subCategoryModel");
  const Product: typeof import("../Model/physicalProductModel") = require("../Model/physicalProductModel");
  const password = generatePassword();
  const hash = await bcrypt.hash(password, 12);
  let result;
  try {
    await mongoose.connect(uri, { directConnection: true, serverSelectionTimeoutMS: 10000 });
    const db = mongoose.connection.db;
    if (!db || db.databaseName !== "highstyle_dev" || !replica.safeParse(await db.admin().command({ hello: 1 })).success) {
      reject("Only a writable single-member local rs0 replica set is supported. No database changes made.");
    }
    await Promise.all([Company, User, Permission, Category, Subcategory, Product].map(model => model.init()));
    const markers = db.collection<Marker>("local_demo_guards");
    result = await mongoose.connection.transaction(async session => {
      const marker = await markers.findOne({ _id: DEMO_MARKER }, { session });
      let company, admin;
      if (marker) {
        company = await Company.findById(marker.companyId).session(session);
        admin = await User.findById(marker.adminId).session(session);
        if (!company || company.name !== DEMO_COMPANY || !admin || admin.email !== DEMO_EMAIL ||
          admin.role !== "Admin" || !company._id.equals(admin.company)) {
          reject("Existing demo identity was modified or removed. No accounts were changed.");
        }
        if (resetPassword) {
          await User.updateOne({ _id: admin._id, email: DEMO_EMAIL, role: "Admin", company: company._id },
            { $set: { password: hash }, $inc: { authVersion: 1 } }, { session, runValidators: true });
        }
      } else {
        if (await User.exists({ email: DEMO_EMAIL }).session(session) || await Company.exists({ name: DEMO_COMPANY }).session(session)) {
          reject("Demo email or company already belongs to an unmarked record. No account was taken over.");
        }
        [company] = await Company.create([{ name: DEMO_COMPANY }], { session });
        const permissions = await provisionPermissions(session);
        [admin] = await User.create([{
          firstname: "HighStyle", lastname: "Demo Admin", email: DEMO_EMAIL, password: hash,
          company: company._id, role: "Admin", permissions, authVersion: 0,
        }], { session });
        await markers.insertOne({ _id: DEMO_MARKER, companyId: company._id, adminId: admin._id, createdAt: new Date() }, { session });
      }
      const totals = await seedCatalog(company._id, fixtures, photos, session);
      return { adminId: String(admin._id), newPassword: !marker || resetPassword, ...totals };
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
  } finally { await mongoose.disconnect(); }

  process.stdout.write(`Local demo products: ${result.created} created, ${result.preserved} preserved (50 total reserved SKUs).\n`);
  process.stdout.write("Admin email: " + DEMO_EMAIL + "\n");
  if (result.newPassword) process.stdout.write("Local password (shown once; store privately): " + password + "\n");
  else process.stdout.write("Existing demo password preserved. Use --reset-password to rotate only this marked demo account.\n");
  authorizeLocalAdmin(source, result.adminId);
  process.stdout.write("Local platform-admin allowlist updated. Restart API. No other accounts or products were overwritten.\n");
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (!args.includes("--confirm-local-demo") || args.some(arg => !["--confirm-local-demo", "--reset-password"].includes(arg))) {
    console.error("Explicit local-only confirmation required: npm run demo:local -- --confirm-local-demo");
    process.exitCode = 1;
  } else seed(args.includes("--reset-password")).catch((error: unknown) => {
    console.error(error instanceof DemoError ? error.message : "Local demo seed could not complete. Check local MongoDB primary, source images and API/.env. No raw secrets printed. If a password was already printed, the database transaction committed. Rerun to repair configuration.");
    process.exitCode = 1;
  });
}
