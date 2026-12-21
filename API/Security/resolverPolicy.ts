import CustomError = require("../Utilities/CustomError");
import { companyId, type Identity, requireCustomer, requireStaff, requireAdmin, requirePlatformAdmin, requireCompany, objectId, pagination } from "./access";

import { createAttemptLimiter, validatePassword } from "./http";
import type { ResolverMap } from "../GraphQL/support/mergeResolvers";
import Media = require("../Model/mediaModel");
import User = require("../Model/userModel");
import Vendor = require("../Model/vendorModel");
import Menu = require("../Model/menuModel");
import Page = require("../Model/pageModel");
import Category = require("../Model/categoryModel");
import SubCategory = require("../Model/subCategoryModel");
import PhysicalProduct = require("../Model/physicalProductModel");
import DigitalProduct = require("../Model/digitalProductModel");

type PolicyArgs = {
  id?: string;
  userId?: string;
  vendorId?: string;
  customerId?: string;
  categoryId?: string;
  deleteImages?: string[];
  imageIds?: string[];
  input?: { category?: string; subcategory?: string; company?: string; password?: string; userId?: string };
  password?: string;
  newPassword?: string;
  pagination?: { page?: number; limit?: number };
  page?: number;
  limit?: number;
};

const limitAuth = createAttemptLimiter();
const AUTH_OPERATIONS = new Set(["login", "loginCustomer", "createCustomer", "forgetPassword", "resetPassword", "notifyMe",
  "beginGuestCheckout", "requestGuestUpgrade", "claimGuestOrder"]);

const PUBLIC = new Set([
  "Mutation.beginGuestCheckout", "Mutation.claimGuestOrder",
  "Query.gulfCatalog", "Query.gulfQuotes",
  "Query.categories", "Query.category", "Query.subcategories", "Query.subcategory",
  "Query.discoverCatalog", "Query.physicalProducts", "Query.physicalProduct", "Query.digitalProducts", "Query.digitalProduct", "Query.getReviews",
  "Mutation.login", "Mutation.loginCustomer", "Mutation.createCustomer", "Mutation.forgetPassword", "Mutation.resetPassword", "Mutation.notifyMe", "Mutation.logout",
]);
const GUEST = new Set([
  "Mutation.startCartCheckout",
  "Query.currentCustomer", "Query.getCart", "Query.GetMyOrder", "Query.checkoutRates",
  "Mutation.createCart", "Mutation.updateCart", "Mutation.deleteCart", "Mutation.AddOrder", "Mutation.cancelCheckout",
  "Mutation.saveCartItem", "Mutation.restoreCartItem", "Mutation.deleteSavedItem",
  "Mutation.requestGuestUpgrade", "Mutation.editOrderAddress", "Mutation.cancelPaidOrder", "Mutation.addOrderItem",
]);
const CUSTOMER = new Set([
  "Query.myCjReturns", "Mutation.requestCjReturn",
  ...GUEST, "Query.walletBalanceMinor",
  "Query.orderTracking", "Mutation.rescheduleDelivery", "Query.exchangeOptions", "Mutation.requestInstantExchange",
  "Query.purchaseWallet", "Query.purchaseManual", "Query.replenishmentOptions", "Query.replenishmentPlans",
  "Mutation.reorderItem", "Mutation.subscribeItem", "Mutation.changeReplenishment",
  "Query.gulfJourney", "Mutation.startGulfCheckout", "Mutation.requestGulfReturn", "Mutation.shipGulfReturn",
  "Query.getFavourites",
  "Mutation.addToFavourite", "Mutation.removeFromFavourite", "Mutation.writeReview", "Mutation.updateReview",
]);
const STAFF = new Set([
  "Query.me", "Query.merchantPhysicalProducts", "Query.merchantDigitalProducts", "Query.merchantPhysicalProduct", "Query.merchantDigitalProduct", "Query.merchantProductAiEnabled", "Mutation.suggestPhysicalProduct", "Query.permissions", "Query.categorieslist", "Query.subcategorieslist", "Query.getAllImages",
  "Query.menus", "Query.menu", "Query.getPage", "Query.listPages", "Mutation.updateMe",
  "Mutation.createCategory", "Mutation.updateCategory", "Mutation.deleteCategory",
  "Mutation.createSubcategory", "Mutation.updateSubcategory", "Mutation.deleteSubcategory",
  "Mutation.createPhysicalProduct", "Mutation.updatePhysicalProduct", "Mutation.deletePhysicalProduct",
  "Mutation.createDigitalProduct", "Mutation.updateDigitalProduct", "Mutation.deleteDigitalProduct",
  "Mutation.uploadImages", "Mutation.deleteImage", "Mutation.createMenu", "Mutation.updateMenu", "Mutation.deleteMenu",
  "Mutation.createPage", "Mutation.updatePage", "Mutation.deletePage",
]);
const ADMIN = new Set([
  "Query.userlist", "Query.users", "Query.userById", "Query.vendorById", "Query.vendors",
  "Mutation.createUser", "Mutation.updateUser", "Mutation.deleteUser", "Mutation.createVendor", "Mutation.updateVendor", "Mutation.deleteVendor",
]);
// These legacy records have no tenant field. They are not safe for arbitrary company admins.
const PLATFORM = new Set([
  "Query.cjOperations", "Mutation.syncCjCatalog", "Mutation.setCjPause", "Mutation.simulateCjOrder",
  "Query.cjReturns", "Mutation.reviewCjReturn",
  "Query.manageOrderTracking", "Mutation.setDeliveryWindows", "Mutation.recordParcelStage", "Mutation.receiveExchangeReturn",
  "Query.gulfOperations", "Query.gulfSyncRuns", "Mutation.reviewGulfReturn", "Mutation.syncGulfCatalog",
  "Mutation.retryGulfDispatch", "Mutation.reconcileGulfDispatch", "Mutation.pollGulfTracking", "Mutation.uploadGulfLabel",
  "Query.getCarts", "Query.getAllOrders", "Query.getOrderById", "Query.getAllTransactions", "Query.getTransactionById",
  "Query.getAllNotification", "Query.getAllEmails", "Query.getAllCardDashboard", "Query.getAllCoupons", "Query.getCouponByID",
  "Mutation.createCoupon", "Mutation.updateCoupon", "Mutation.deleteCoupons", "Mutation.sendInvoiceEmail", "Mutation.updateOrderStatus",
]);
const DISABLED = new Set(["Mutation.register", "Mutation.createOrder", "Mutation.updateTransactionStatus", "Mutation.deleteOldPendingOrders"]);

type Owned = { _id: unknown; company?: unknown; role?: string; images?: readonly string[] };
type Resource = { findById(id: string): PromiseLike<Owned | null> };
const RESOURCES: Record<string, [Resource, "id" | "userId" | "vendorId"]> = {
  "Query.userById": [User, "userId"], "Mutation.updateUser": [User, "userId"], "Mutation.deleteUser": [User, "userId"],
  "Query.vendorById": [Vendor, "vendorId"], "Mutation.updateVendor": [Vendor, "id"], "Mutation.deleteVendor": [Vendor, "id"],
  "Query.menu": [Menu, "id"], "Mutation.updateMenu": [Menu, "id"], "Mutation.deleteMenu": [Menu, "id"],
  "Query.getPage": [Page, "id"], "Mutation.updatePage": [Page, "id"], "Mutation.deletePage": [Page, "id"],
  "Mutation.updateCategory": [Category, "id"], "Mutation.deleteCategory": [Category, "id"],
  "Mutation.updateSubcategory": [SubCategory, "id"], "Mutation.deleteSubcategory": [SubCategory, "id"],
  "Mutation.updatePhysicalProduct": [PhysicalProduct, "id"], "Mutation.deletePhysicalProduct": [PhysicalProduct, "id"],
  "Mutation.updateDigitalProduct": [DigitalProduct, "id"], "Mutation.deleteDigitalProduct": [DigitalProduct, "id"],
};

async function authorize(key: string, args: PolicyArgs = {}, context: Identity) {
  if (DISABLED.has(key)) throw new CustomError("This operation is disabled; use the approved operational workflow", 403);
  if (PUBLIC.has(key)) return;
  if (CUSTOMER.has(key)) {
    requireCustomer(context, args.customerId || args.userId || args.input?.userId || context?.userId);
    if (context.user?.isGuest && !GUEST.has(key)) throw new CustomError("Registered customer required", 403);
    return;
  }
  if (PLATFORM.has(key)) requirePlatformAdmin(context);
  else if (ADMIN.has(key)) requireAdmin(context);
  else if (STAFF.has(key)) requireStaff(context);
  else throw new CustomError("Operation is not authorized", 403);

  const resource = RESOURCES[key];
  if (resource) {
    const [Model] = resource;
    const record = requireCompany(await Model.findById(objectId(args[resource[1]])), context);
    if (args.deleteImages?.some(image => !record.images?.includes(image))) {
      throw new CustomError("Only images belonging to this product can be deleted", 400);
    }
    if (key === "Mutation.deleteUser" && (record.role === "Admin" || String(record._id) === String(context.userId))) {
      throw new CustomError("Administrator/self deletion requires a separate reviewed workflow", 403);
    }
  }
  if (key === "Mutation.deleteImage") {
    if (!Array.isArray(args.imageIds) || !args.imageIds.length || args.imageIds.length > 100) throw new CustomError("Invalid image selection", 400);
    const ids = new Set(args.imageIds.map(id => objectId(id)));
    if (ids.size !== args.imageIds.length) throw new CustomError("Duplicate images in selection", 400);
    // Verify the whole selection before deleting a single file.
    const count = await Media.countDocuments({ _id: { $in: [...ids] }, company: companyId(context) });
    if (count !== ids.size) throw new CustomError("Resource not found", 404);
  }
  const resources: [string | undefined, Resource][] = [[args.input?.category || args.categoryId, Category], [args.input?.subcategory, SubCategory]];
  for (const [id, model] of resources) {
    if (id) requireCompany(await model.findById(objectId(id)), context);
  }
  if (key === "Mutation.updateMe" && args.input?.company && String(args.input.company) !== String(context.user?.company)) {
    throw new CustomError("Company membership cannot be changed through profile updates", 403);
  }
}

type RootResolver = (parent: unknown, args: PolicyArgs, context: Identity & { ip?: string }, info?: unknown) => unknown;

function secureResolvers(resolvers: ResolverMap) {
  const secured: Record<string, Record<string, RootResolver>> = { ...resolvers };
  for (const type of ["Query", "Mutation"]) {
    secured[type] = Object.fromEntries(Object.entries(resolvers[type] || {}).map(([name, resolve]) => [name, async (parent: unknown, args: PolicyArgs, context: Identity & { ip?: string }, info?: unknown) => {
      if (type === "Mutation" && AUTH_OPERATIONS.has(name)) limitAuth(`${context?.ip || "internal"}:${name}`);
      await authorize(`${type}.${name}`, args, context);
      if (type === "Mutation" && ["createCustomer", "resetPassword", "createUser", "updateUser", "createVendor", "updateVendor"].includes(name)) {
        const password = args.newPassword ?? args.password ?? args.input?.password;
        if (password != null) validatePassword(password);
      }
      const page = args.pagination?.page ?? args.page ?? 1;
      const limit = args.pagination?.limit ?? args.limit ?? 10;
      pagination(page, limit);
      return resolve(parent, args, context, info);
    }]));
  }
  return secured;
}

export { secureResolvers, authorize, PUBLIC, CUSTOMER, STAFF, ADMIN, PLATFORM, DISABLED };
