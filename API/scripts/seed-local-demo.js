"use strict";
// Explicit CLI only. Never mounted as a route or run on server startup.
const fs = require("node:fs");
const path = require("node:path");
const { parseEnv } = require("node:util");
const { randomUUID } = require("node:crypto");
const { DEMO_EMAIL, DEMO_COMPANY, DEMO_MARKER, makeFixtures, validateLocalEnv, withPlatformAdmin, generatePassword } = require("./local-demo-fixtures");
const API_ROOT = path.resolve(__dirname, "..");
const ENV_FILE = path.join(API_ROOT, ".env");
const SOURCE_DIR = path.resolve(API_ROOT, "../frontend/public/assets/images/pro3");
const UPLOAD_ROOT = path.join(API_ROOT, "uploads");
const PHOTO_DIR = path.join(UPLOAD_ROOT, DEMO_MARKER);
class DemoError extends Error {}
function reject(message) { throw new DemoError(message); }
function isJpeg(data) { return data.length >= 12 && data[0] === 255 && data[1] === 216 && data[2] === 255; }
function readLocalConfiguration() {
  if (!fs.lstatSync(ENV_FILE).isFile()) reject("API/.env must be a regular local file, not a symlink.");
  const source = fs.readFileSync(ENV_FILE, "utf8");
  const env = parseEnv(source);
  try { validateLocalEnv(env); withPlatformAdmin(source, "000000000000000000000000"); }
  catch (error) { reject(error.message); }
  return { source, env };
}
function preparePhotos(fixtures) {
  const photos = new Map();
  for (const {sourceFile} of fixtures) {
    if (photos.has(sourceFile)) continue;
    if (!/^\d{1,2}\.jpg$/.test(sourceFile)) reject("Unexpected demo source image name.");
    const source = path.join(SOURCE_DIR, sourceFile);
    if (!fs.existsSync(source) || !fs.lstatSync(source).isFile()) reject("Existing product image missing from checkout: " + sourceFile);
    const bytes = fs.readFileSync(source);
    if (!isJpeg(bytes) || bytes.length > 8 * 1024 * 1024) reject("Invalid existing product JPEG: " + sourceFile);
    photos.set(sourceFile, bytes);
  }
  return photos;
}
function installPhoto(SKU, bytes) {
  if (!/^HS-DEMO-2027-\d{3}$/.test(SKU)) reject("Invalid demo SKU.");
  for (const dir of [UPLOAD_ROOT, PHOTO_DIR]) {
    fs.mkdirSync(dir, {recursive:true});
    if (!fs.lstatSync(dir).isDirectory()) reject("Demo upload directory is not a real directory.");
  }
  const filename = path.join(PHOTO_DIR, SKU + ".jpg");
  try { fs.writeFileSync(filename, bytes, {flag:"wx",mode:0o644}); }
  catch (error) {
    if (error.code !== "EEXIST") throw error;
    if (!fs.lstatSync(filename).isFile() || !isJpeg(fs.readFileSync(filename))) reject("Existing demo image conflicts with the expected JPEG; it was not changed.");
  }
  return "/uploads/" + DEMO_MARKER + "/" + SKU + ".jpg";
}
function authorizeLocalAdmin(original, id) {
  if (fs.readFileSync(ENV_FILE, "utf8") !== original) reject("API/.env changed during seeding. Rerun the same command after reviewing it.");
  const next = withPlatformAdmin(original, id);
  if (next === original) return;
  const tmp = ENV_FILE + ".demo-" + randomUUID();
  try { fs.writeFileSync(tmp, next, {flag:"wx",mode:0o600}); fs.renameSync(tmp, ENV_FILE); }
  finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); }
}
async function seed({ resetPassword }) {
  const { source, env } = readLocalConfiguration();
  const fixtures = makeFixtures();
  const photos = preparePhotos(fixtures);
  // Deliberately load database dependencies only after the local-only guard.
  const mongoose = require("mongoose");
  const bcrypt = require("bcryptjs");
  const { PERMISSION_MATRIX } = require("./bootstrap-local-admin");
  const Company = require("../Model/companyModel");
  const User = require("../Model/userModel");
  const Permission = require("../Model/permissionModel");
  const Category = require("../Model/categoryModel");
  const Subcategory = require("../Model/subCategoryModel");
  const Product = require("../Model/physicalProductModel");
  const password = generatePassword();
  const hash = await bcrypt.hash(password, 12);
  let session, result;
  try {
    await mongoose.connect(env.MONGODB_ATLAS, {directConnection:true,serverSelectionTimeoutMS:10000});
    const hello = await mongoose.connection.db.admin().command({hello:1});
    if (mongoose.connection.name !== "highstyle_dev" || hello.setName !== "rs0" || hello.isWritablePrimary !== true || hello.hosts?.length !== 1 || !/^(?:127\.0\.0\.1|localhost):(?:27017|27018)$/.test(hello.hosts[0])) reject("Only a writable single-member local rs0 replica set is supported. No database changes made.");
    await Promise.all([Company,User,Permission,Category,Subcategory,Product].map(model=>model.init()));
    const markers = mongoose.connection.db.collection("local_demo_guards");
    session = await mongoose.startSession();
    await session.withTransaction(async()=>{
      let marker = await markers.findOne({_id:DEMO_MARKER},{session});
      let company, admin, newPassword = false;
      if (marker) {
        company = await Company.findById(marker.companyId).session(session);
        admin = await User.findById(marker.adminId).session(session);
        if (!company || company.name !== DEMO_COMPANY || !admin || admin.email !== DEMO_EMAIL || admin.role !== "Admin" || String(admin.company) !== String(company._id)) reject("Existing demo identity was modified or removed. No accounts were changed.");
        if (resetPassword) {
          await User.updateOne({_id:admin._id,email:DEMO_EMAIL,role:"Admin",company:company._id},{$set:{password:hash},$inc:{authVersion:1}},{session,runValidators:true});
          newPassword = true;
        }
      } else {
        if (await User.exists({email:DEMO_EMAIL}).session(session) || await Company.exists({name:DEMO_COMPANY}).session(session)) reject("Demo email or company already belongs to an unmarked record. No account was taken over.");
        [company] = await Company.create([{name:DEMO_COMPANY}],{session});
        const permissions = [];
        for (const [module,names] of Object.entries(PERMISSION_MATRIX)) for (const name of names) {
          const permission = await Permission.findOneAndUpdate({module,name},{$setOnInsert:{module,name,description:"Local development permission"}},{upsert:true,new:true,session,setDefaultsOnInsert:true});
          permissions.push(permission._id);
        }
        [admin] = await User.create([{firstname:"HighStyle",lastname:"Demo Admin",email:DEMO_EMAIL,password:hash,company:company._id,role:"Admin",permissions,authVersion:0}],{session});
        await markers.insertOne({_id:DEMO_MARKER,companyId:company._id,adminId:admin._id,createdAt:new Date()},{session});
        newPassword = true;
      }
      let created=0, preserved=0;
      for (const fixture of fixtures) {
        const {category,subcategory,sourceFile,...product} = fixture;
        const existing = await Product.findOne({SKU:product.SKU}).session(session);
        if (existing) {
          if (String(existing.company) !== String(company._id)) reject("A reserved demo SKU belongs to another company. No product was overwritten.");
          preserved++; continue;
        }
        const cat = await Category.findOneAndUpdate({company:company._id,name:category,type:"Physical"},{$setOnInsert:{company:company._id,name:category,type:"Physical",description:"Local sample collection / مجموعة تجريبية محلية"}},{session,upsert:true,new:true,runValidators:true});
        const sub = await Subcategory.findOneAndUpdate({company:company._id,category_id:cat._id,name:subcategory,type:"Physical"},{$setOnInsert:{company:company._id,category_id:cat._id,name:subcategory,type:"Physical",description:"Local sample category / فئة تجريبية محلية"}},{session,upsert:true,new:true,runValidators:true});
        const image = installPhoto(product.SKU, photos.get(sourceFile));
        await Product.create([{...product,company:company._id,category:cat._id,subcategory:sub._id,images:[image]}],{session});
        created++;
      }
      result = {adminId:String(admin._id),newPassword,created,preserved};
    },{readConcern:{level:"snapshot"},writeConcern:{w:"majority"}});
  } finally { if(session) await session.endSession(); await mongoose.disconnect(); }
  console.log("Local demo products: " + result.created + " created, " + result.preserved + " preserved (50 total reserved SKUs).");
  console.log("Admin email: " + DEMO_EMAIL);
  if (result.newPassword) console.log("Local password (shown once; store privately): " + password);
  else console.log("Existing demo password preserved. Use --reset-password to rotate only this marked demo account.");
  authorizeLocalAdmin(source,result.adminId);
  console.log("Local platform-admin allowlist updated; restart API. No other accounts or products were overwritten.");
}
if(require.main===module) {
  const args=process.argv.slice(2);
  if (!args.includes("--confirm-local-demo") || args.some(a=>!["--confirm-local-demo","--reset-password"].includes(a))) {
    console.error("Explicit local-only confirmation required: npm run demo:local -- --confirm-local-demo"); process.exitCode=1;
  } else seed({resetPassword:args.includes("--reset-password")}).catch(error=>{
    console.error(error instanceof DemoError ? error.message : "Local demo seed could not complete. Check local MongoDB primary, source images and API/.env. No raw secrets printed. If a password was already printed, the database transaction committed; rerun to repair configuration."); process.exitCode=1;
  });
}
