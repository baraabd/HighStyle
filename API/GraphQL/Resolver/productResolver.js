"use strict";
const PhysicalProduct = require("../../Model/physicalProductModel");
const DigitalProduct = require("../../Model/digitalProductModel");
const CustomError = require("../../Utilities/CustomError");
const Company = require("../../Model/companyModel");
const Permission = require("../../Model/permissionModel");
const mongoose = require("mongoose");
const { checkPermission } = require("../../Utilities/permissionMiddleware");
const { listCatalog } = require("../../Services/catalogListing");
const { stageProductImages } = require("../../Services/productImages");
const { requireStaff, objectId } = require("../../Security/access");
const { createAttemptLimiter } = require("../../Security/http");
const { aiEnabled, suggestProduct } = require("../../Services/maisonProductAi");
const addProductPermission = { module: "Products", name: "Add Products" };
const merchantAiUserLimit = createAttemptLimiter({ limit: 6, windowMs: 3600000 });
const merchantAiCompanyLimit = createAttemptLimiter({ limit: 24, windowMs: 3600000 });
const merchantAiGlobalLimit = createAttemptLimiter({ limit: 60, windowMs: 3600000 });
let activeSuggestions = 0;

async function merchantCompany(context) {
  const staff = requireStaff(context);
  const permissions = (staff.permissions || []).map(p => p._id || p);
  if (!permissions.length || !await Permission.exists({ _id: { $in: permissions }, module: "Products", name: { $in: ["Add Products", "Edit Products", "Delete Products"] } })) throw new CustomError("Merchant product permission required", 403);
  return new mongoose.Types.ObjectId(objectId(staff.company?._id || staff.company, "Company"));
}
async function companyFor(context) {
  const staff = requireStaff(context);
  const company = await Company.findById(objectId(staff.company?._id || staff.company, "Company"));
  if (!company) throw new CustomError("Company not found", 404);
  return company;
}
function mutationError(error) {
  if (error.name === "VersionError") return new CustomError("Product changed during this edit. Refresh and retry.", 409);
  if (error.code === 11000) return new CustomError("This SKU is already in use", 409);
  if (error.name === "ValidationError") return new CustomError("Product details do not satisfy the catalog constraints", 400);
  return new CustomError(error.statusCode ? error.message : "Product operation failed", error.statusCode || 500);
}
function productInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new CustomError("Product details are required", 400);
  for (const key of ["_id", "__v", "company", "reservedQuantity"]) if (Object.hasOwn(input, key)) throw new CustomError("Server-owned product fields cannot be changed", 400);
  return input;
}
async function createProduct(Model, kind, { input, images }, context) {
  let staged;
  try {
    const company = await companyFor(context);
    const product = new Model({ ...productInput(input), company: company._id });
    await product.validate();
    staged = await stageProductImages([], images, [], `${company.name.replace(/\s+/g, "")}/Products/${kind}Products`);
    product.images = staged.images;
    await product.save();
    return product;
  } catch (error) { await staged?.rollback(); throw mutationError(error); }
}
async function updateProduct(Model, kind, { id, input, images, deleteImages }, context) {
  let staged;
  try {
    const company = await companyFor(context);
    const product = await Model.findOne({ _id: objectId(id), company: company._id });
    if (!product || product.bgProductId) throw new CustomError("Product not found", 404);
    const details = productInput(input);
    if (kind === "physical" && details.stockQuantity != null && (!Number.isSafeInteger(details.stockQuantity) || details.stockQuantity < product.reservedQuantity)) throw new CustomError("Stock cannot be negative or lower than reserved quantities", 409);
    Object.assign(product, details);
    await product.validate();
    staged = await stageProductImages(product.images, images, deleteImages, `${company.name.replace(/\s+/g, "")}/Products/${kind}Products`);
    product.images = staged.images;
    await product.save();
    await staged.committed();
    return product;
  } catch (error) { await staged?.rollback(); throw mutationError(error); }
}
async function deleteProduct(Model, physical, { id }, context) {
  try {
    const company = await companyFor(context);
    const product = await Model.findOne({ _id: objectId(id), company: company._id });
    if (!product || product.bgProductId) throw new CustomError("Product not found", 404);
    const filter = { _id: product._id, company: company._id, __v: product.__v };
    if (physical) filter.$or = [{ reservedQuantity: 0 }, { reservedQuantity: { $exists: false } }];
    const result = await Model.findOneAndDelete(filter);
    if (!result) throw new CustomError("Product changed or has active reservations. Refresh and retry.", 409);
    const cleanup = await stageProductImages(product.images, [], product.images, "");
    await cleanup.committed();
    return true;
  } catch (error) { throw mutationError(error); }
}
const allowed = (name, resolve) => checkPermission({ module: "Products", name })(resolve);
module.exports = {
  Query: {
    merchantPhysicalProducts: async (_, args, context) => listCatalog(PhysicalProduct, args, true, await merchantCompany(context)),
    merchantDigitalProducts: async (_, args, context) => listCatalog(DigitalProduct, args, false, await merchantCompany(context)),
    merchantPhysicalProduct: async (_, { id }, context) => PhysicalProduct.findOne({ bgProductId: { $exists: false }, _id: objectId(id), company: await merchantCompany(context) }),
    merchantDigitalProduct: async (_, { id }, context) => DigitalProduct.findOne({ _id: objectId(id), company: await merchantCompany(context) }),
    merchantProductAiEnabled: checkPermission(addProductPermission)(async (_, args, context) => { requireStaff(context); return aiEnabled(); }),
    physicalProducts: (_, args) => listCatalog(PhysicalProduct, args, true, null, true),
    physicalProduct: (_, { id }) => PhysicalProduct.findOne({ bgProductId: { $exists: false }, _id: objectId(id), status: "Available" }),
    digitalProducts: (_, args) => listCatalog(DigitalProduct, args, false, null, true),
    digitalProduct: (_, { id }) => DigitalProduct.findOne({ _id: objectId(id), status: "Available" }),
  },
  Mutation: {
    suggestPhysicalProduct: checkPermission(addProductPermission)(async (_, { input, image }, context) => {
      const staff = requireStaff(context);
      if (!aiEnabled()) throw new CustomError("Product AI disabled; manual entry remains available", 503);
      if (activeSuggestions >= 2) throw new CustomError("Product AI busy; retry later", 429);
      merchantAiUserLimit(objectId(context.userId)); merchantAiCompanyLimit(objectId(staff.company?._id || staff.company)); merchantAiGlobalLimit("all");
      activeSuggestions++;
      try { return await suggestProduct(input, image); } finally { activeSuggestions--; }
    }),
    createPhysicalProduct: allowed("Add Products", (_, args, context) => createProduct(PhysicalProduct, "physical", args, context)),
    updatePhysicalProduct: allowed("Edit Products", (_, args, context) => updateProduct(PhysicalProduct, "physical", args, context)),
    deletePhysicalProduct: allowed("Delete Products", (_, args, context) => deleteProduct(PhysicalProduct, true, args, context)),
    createDigitalProduct: allowed("Add Products", (_, args, context) => createProduct(DigitalProduct, "digital", args, context)),
    updateDigitalProduct: allowed("Edit Products", (_, args, context) => updateProduct(DigitalProduct, "digital", args, context)),
    deleteDigitalProduct: allowed("Delete Products", (_, args, context) => deleteProduct(DigitalProduct, false, args, context)),
  },
};
