import { Types } from "mongoose";
import { publishedCjScope } from "../../Cj/catalogPolicy";
import PhysicalProduct = require("../../Model/physicalProductModel");
import DigitalProduct = require("../../Model/digitalProductModel");
import CustomError = require("../../Utilities/CustomError");
import Permission = require("../../Model/permissionModel");
import { checkPermission } from "../../Utilities/permissionMiddleware";
import { discoverCatalog, type DiscoveryRequest } from "../../Services/catalogDiscovery";
import { listCatalog, type CatalogFilter } from "../../Services/catalogListing";
import { stageProductImages } from "../../Services/productImages";
import { companyId, refId, requireStaff, objectId, type Identity } from "../../Security/access";
import { createAttemptLimiter } from "../../Security/http";
import { aiEnabled, suggestProduct } from "../../Services/maisonProductAi";
import { companyFor, type ById } from "../support/collection";
import type { LicenseType, ProductStatus } from "../../Domain/commerceContracts";

import type { PurchaseFields } from "../../Utilities/purchaseFields";

type Kind = "physical" | "digital";
type ProductFields = PurchaseFields & Partial<{
  title: string; description: string; SKU: string; price: number; discount: number;
  category: string; subcategory: string; status: ProductStatus; tags: string[];
  metaTitle: string; metaDescription: string; colors: string[]; sizes: string[];
  deliveryDays: number | null; rainproof: boolean | null;
  stockQuantity: number; licenseType: LicenseType; fileFormat: string; fileSize: string;
  version: string; compatibility: string[];
}>;
type Write = { input: ProductFields | null; images?: unknown[]; deleteImages?: string[] };
type Suggest = { input: { notes: string; consent: boolean; language: string }; image?: unknown };
const allowed = (action: string) => checkPermission({ module: "Products", name: `${action} Products` });
const merchantAiUserLimit = createAttemptLimiter({ limit: 6, windowMs: 3600000 });
const merchantAiCompanyLimit = createAttemptLimiter({ limit: 24, windowMs: 3600000 });
const merchantAiGlobalLimit = createAttemptLimiter({ limit: 60, windowMs: 3600000 });
let activeSuggestions = 0;

async function merchantCompany(context: Identity) {
  const staff = requireStaff(context);
  const permissions = (staff.permissions || []).map(permission => objectId(refId(permission)));
  if (!permissions.length || !await Permission.exists({ _id: { $in: permissions }, module: "Products", name: { $in: ["Add Products", "Edit Products", "Delete Products"] } })) throw new CustomError("Merchant product permission required", 403);
  return new Types.ObjectId(companyId(context));
}

function mutationError(error: unknown) {
  if (error instanceof CustomError) return error;
  if (error instanceof Error) {
    if (error.name === "VersionError") return new CustomError("Product changed during this edit. Refresh and retry.", 409);
    if ("code" in error && error.code === 11000) return new CustomError("This SKU is already in use", 409);
    if (error.name === "ValidationError") return new CustomError("Product details do not satisfy the catalog constraints", 400);
  }
  return new CustomError("Product operation failed", 500);
}

async function findProduct(kind: Kind, id: string, company: Types.ObjectId) {
  const filter = { _id: objectId(id), company };
  const product = await (kind === "physical"
    ? PhysicalProduct.findOne({ ...filter, bgProductId: { $exists: false } })
    : DigitalProduct.findOne(filter));
  if (!product) throw new CustomError("Product not found", 404);
  if ("cjVid" in product && product.cjVid) throw new CustomError("Use the supplier catalog to manage this product", 409);
  return product;
}

// GraphQL validates the input fields for each product type before this write.
async function saveProduct(kind: Kind, args: Write | (Write & ById), context: Identity) {
  let staged: Awaited<ReturnType<typeof stageProductImages>> | undefined;
  try {
    const { input, images, deleteImages } = args;
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new CustomError("Product details are required", 400);
    for (const key of ["_id", "__v", "company", "reservedQuantity", "bgProductId"]) {
      if (Object.hasOwn(input, key)) throw new CustomError("Server-owned product fields cannot be changed", 400);
    }
    if (Object.keys(input).some(key => key.startsWith("cj")) || /^CJ:/i.test(input.SKU?.trim() ?? "")) {
      throw new CustomError("Supplier product identities are reserved", 400);
    }
    const company = await companyFor(context);
    const product = "id" in args
      ? await findProduct(kind, args.id, company._id)
      : kind === "physical" ? new PhysicalProduct({ company: company._id }) : new DigitalProduct({ company: company._id });
    if ("reservedQuantity" in product && input.stockQuantity != null &&
        (!Number.isSafeInteger(input.stockQuantity) || input.stockQuantity < product.reservedQuantity)) {
      throw new CustomError("Stock cannot be negative or lower than reserved quantities", 409);
    }
    Object.assign(product, input);
    await product.validate();
    staged = await stageProductImages(product.images, images, deleteImages, `${company.name.replace(/\s+/g, "")}/Products/${kind}Products`);
    product.set("images", staged.images);
    await product.save();
    await staged.committed();
    return product;
  } catch (error) {
    await staged?.rollback();
    throw mutationError(error);
  }
}

async function deleteProduct(kind: Kind, { id }: ById, context: Identity) {
  try {
    const company = await companyFor(context);
    const product = await findProduct(kind, id, company._id);
    const filter = { _id: product._id, company: company._id, __v: product.__v };
    const result = await (kind === "physical"
      ? PhysicalProduct.findOneAndDelete({ ...filter, cjVid: { $exists: false }, bgProductId: { $exists: false }, $or: [{ reservedQuantity: 0 }, { reservedQuantity: { $exists: false } }] })
      : DigitalProduct.findOneAndDelete(filter));
    if (!result) throw new CustomError("Product changed or has active reservations. Refresh and retry.", 409);
    const cleanup = await stageProductImages(product.images, [], product.images, "");
    await cleanup.committed();
    return true;
  } catch (error) { throw mutationError(error); }
}

const create = (kind: Kind) => allowed("Add")((_: unknown, args: Write, ctx: Identity) => saveProduct(kind, args, ctx));
const update = (kind: Kind) => allowed("Edit")((_: unknown, args: Write & ById, ctx: Identity) => saveProduct(kind, { ...args, id: objectId(args.id) }, ctx));
const remove = (kind: Kind) => allowed("Delete")((_: unknown, args: ById, ctx: Identity) => deleteProduct(kind, args, ctx));

export = {
  Query: {
    discoverCatalog: (_: unknown, args: DiscoveryRequest) => discoverCatalog(args),
    merchantPhysicalProducts: async (_: unknown, args: CatalogFilter, ctx: Identity) => listCatalog(PhysicalProduct, args, true, await merchantCompany(ctx)),
    merchantDigitalProducts: async (_: unknown, args: CatalogFilter, ctx: Identity) => listCatalog(DigitalProduct, args, false, await merchantCompany(ctx)),
    merchantPhysicalProduct: async (_: unknown, { id }: ById, ctx: Identity) => PhysicalProduct.findOne({ bgProductId: { $exists: false }, _id: objectId(id), company: await merchantCompany(ctx) }).select("+manualText"),
    merchantDigitalProduct: async (_: unknown, { id }: ById, ctx: Identity) => DigitalProduct.findOne({ _id: objectId(id), company: await merchantCompany(ctx) }).select("+manualText"),
    merchantProductAiEnabled: allowed("Add")((_: unknown, _args: unknown, ctx: Identity) => { requireStaff(ctx); return aiEnabled(); }),
    physicalProducts: (_: unknown, args: CatalogFilter) => listCatalog(PhysicalProduct, args, true, null, true),
    physicalProduct: (_: unknown, { id }: ById) => PhysicalProduct.findOne({ ...publishedCjScope(), bgProductId: { $exists: false }, _id: objectId(id), status: "Available" }),
    digitalProducts: (_: unknown, args: CatalogFilter) => listCatalog(DigitalProduct, args, false, null, true),
    digitalProduct: (_: unknown, { id }: ById) => DigitalProduct.findOne({ _id: objectId(id), status: "Available" }),
  },
  Mutation: {
    suggestPhysicalProduct: allowed("Add")(async (_: unknown, { input, image }: Suggest, ctx: Identity) => {
      const company = companyId(ctx);
      if (!aiEnabled()) throw new CustomError("Product AI disabled; manual entry remains available", 503);
      if (activeSuggestions >= 2) throw new CustomError("Product AI busy; retry later", 429);
      merchantAiUserLimit(objectId(ctx.userId));
      merchantAiCompanyLimit(company);
      merchantAiGlobalLimit("all");
      activeSuggestions++;
      try { return await suggestProduct(input, image); } finally { activeSuggestions--; }
    }),
    createPhysicalProduct: create("physical"), updatePhysicalProduct: update("physical"), deletePhysicalProduct: remove("physical"),
    createDigitalProduct: create("digital"), updateDigitalProduct: update("digital"), deleteDigitalProduct: remove("digital"),
  },
};
