// Explicit, repeatable staging fixtures. This script never writes production data.
import { config } from "dotenv";
import connect = require("../Config/DataBase");
import mongoose = require("mongoose");
import Company = require("../Model/companyModel");
import Category = require("../Model/categoryModel");
import PhysicalProduct = require("../Model/physicalProductModel");

function seedDatabaseName(mongoUri?: string) {
  let database;
  try {
    // Use the real driver parser: WHATWG URL rejects valid multi-host URIs.
    // Constructing a client and selecting a database does not open a connection.
    database = new mongoose.mongo.MongoClient(mongoUri ?? "").db().databaseName;
  } catch {
    // Never include the URI or a driver exception that may contain credentials.
    throw new Error("Invalid staging database configuration");
  }
  if (database !== "highstyle_staging") {
    throw new Error("Unexpected staging database; refusing connection before model initialization");
  }
  return database;
}

async function seedStaging() {
  if (process.env.SEED_STAGING_CATALOG !== "true") return;
  if (process.env.APP_ENV !== "staging") throw new Error("Catalog fixtures are restricted to staging");
  const database = seedDatabaseName(process.env.MONGODB_ATLAS);
  await connect();
  try {
    if (mongoose.connection.name !== database) throw new Error("Unexpected staging database; no fixtures were written");
    if (await PhysicalProduct.exists({ SKU: { $not: /^STAGING-/ } })) throw new Error("Non-fixture catalog found; refusing automatic seeding");
    await Promise.all([Company.init(), Category.init(), PhysicalProduct.init()]);
    const company = await Company.findOneAndUpdate({ name: "HighStyle Staging Fixtures" }, { $setOnInsert: { name: "HighStyle Staging Fixtures" } }, { upsert: true, returnDocument: "after" });
    const category = await Category.findOneAndUpdate({ company: company._id, name: "Studio collection" }, { $setOnInsert: { company: company._id, name: "Studio collection", type: "Physical", description: "Staging catalog for purchase acceptance only." } }, { upsert: true, returnDocument: "after" });
    const samples: [string, string, number, number][] = [
      ["Studio edit 01", "1.jpg", 39, 12],
      ["Studio edit 02", "5.jpg", 49, 8],
      ["Studio edit 03", "10.jpg", 59, 6],
      ["Studio edit 04", "15.jpg", 69, 4],
      ["Studio edit 05", "20.jpg", 45, 2],
      ["Studio edit 06", "25.jpg", 55, 0],
    ];
    for (let i = 0; i < samples.length; i++) {
      const [title, image, price, stockQuantity] = samples[i];
      const SKU = `STAGING-STUDIO-${String(i + 1).padStart(2, "0")}`;
      await PhysicalProduct.findOneAndUpdate({ SKU }, { $setOnInsert: {
        SKU, title, price, stockQuantity, reservedQuantity: 0, company: company._id, category: category._id,
        discount: 0, status: "Available", sizes: ["S", "M", "L"], colors: [], tags: ["staging", "sample"],
        description: "Staging sample for testing product selection, cart updates and Stripe test checkout. This item is not offered for a real purchase. منتج تجريبي لاختبار المتجر والسلة والدفع التجريبي، وليس معروضًا للبيع الحقيقي.",
        images: [`/assets/images/pro3/${image}`],
      } }, { upsert: true, runValidators: true });
    }
    process.stdout.write("Staging catalog ready: 6 explicitly tagged test products. Existing stock preserved.\n");
  } finally {
    await mongoose.disconnect();
  }
}
if (require.main === module) {
  config({ quiet: true });
  seedStaging().catch(() => {
    console.error("Staging catalog initialization failed. Check isolated staging configuration.");
    process.exitCode = 1;
  });
}
export { seedStaging, seedDatabaseName };
