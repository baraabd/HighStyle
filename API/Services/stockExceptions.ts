import { Types, type PipelineStage } from "mongoose";
import Order = require("../Model/orderModel");
import Product = require("../Model/physicalProductModel");
import CustomError = require("../Utilities/CustomError");
import { requireCustomer, type Identity, objectId } from "../Security/access";
import { checkPermission } from "../Utilities/permissionMiddleware";
import { rankAlternatives } from "../Domain/stockAlternatives";
import { catalogFilter } from "../Gulf/catalog/live";
import { ownedOrderStages } from "./ownedOrders";

type Id = Types.ObjectId;
type Lookup = { orderId?: string | null; before?: string | null };
type Selection = { orderId: string; lineId: string };
type Row = {
  _id: Id; updatedAt: Date; bgOrderId?: number; products: {
    _id: Id; productId: Id; title: string; quantity: number; color?: string; size?: string;
    shortageAt?: Date; requestedProductId?: Id; requestedTitle?: string;
  };
};
type Candidate = Parameters<typeof rankAlternatives>[1][number];
type Options = { _id: Id; candidates: Candidate[] };

const viewSales = checkPermission({ module: "Sales", name: "View Sales" });
const editProducts = checkPermission({ module: "Products", name: "Edit Products" });
const asId = (id: unknown) => new Types.ObjectId(objectId(id));
const stale = () => new CustomError("Stock exception changed or unavailable. Refresh the order.", 409);

// Saleable stock can legitimately be zero after settlement. Only a verified
// dispatch shortage or a staff report establishes that a paid line is missing.
const eligible = {
  orderStatus: "PENDING" as const, paymentStatus: "PAID" as const, inventoryStatus: "COMMITTED" as const,
  disputedAt: null, refundedAmountMinor: 0, externalOrderId: null,
  $or: [{ dispatchStatus: { $exists: false } }, { dispatchStatus: "PENDING" as const }, { dispatchStatus: "RETRY" as const }],
};

function loadRows(context: Identity, args: Lookup, merchant: boolean) {
  const reportedOnly = !merchant || args.orderId == null;
  const filter = {
    ...eligible,
    ...(!merchant ? { customer: asId(requireCustomer(context)) } : {}),
    ...(args.orderId != null ? { _id: asId(args.orderId) }
      : args.before != null ? { _id: { $lt: asId(args.before) } } : {}),
    ...(reportedOnly ? { "products.shortageAt": { $exists: true } } : {}),
  };
  return Order.aggregate<Row>([
    { $match: filter },
    { $sort: { _id: -1 } },
    ...(merchant ? ownedOrderStages(context) : []),
    { $limit: 8 },
    { $project: { products: 1, updatedAt: 1, bgOrderId: 1 } },
    { $unwind: "$products" },
    { $match: {
      "products.productType": "PHYSICAL", "products.productId": { $type: "objectId" },
      "products._id": { $type: "objectId" },
      ...(reportedOnly ? { "products.shortageAt": { $type: "date" } } : {}),
    } },
    { $sort: { _id: -1, "products._id": 1 } },
  ]).option({ maxTimeMS: 5000 }).exec();
}

async function liveSupplier() {
  if (process.env.GULF_ENABLED !== "true") return null;
  try {
    const filter = await catalogFilter();
    return { ...filter, company: asId(filter.company) };
  } catch (error) {
    // When the feed expires, keep the incident visible but suppress stale choices.
    if (error instanceof CustomError && error.statusCode === 503 ||
        error instanceof Error && error.message === "BG_VENDOR_IDS_REQUIRED") return null;
    throw error;
  }
}

// Batch all lines in each catalog. Join only against the source tenant and
// the same local category or supplier product family.
async function findOptions(rows: Row[], supplier: boolean): Promise<Options[]> {
  const requests = rows.filter(row => Boolean(row.bgOrderId) === supplier && row.products.shortageAt)
    .map(({ products }) => ({
      line: products._id, source: products.productId, quantity: products.quantity,
      size: products.size || null, color: products.color || null,
    }));
  if (!requests.length) return [];
  const selection = supplier ? await liveSupplier() : { bgProductId: { $exists: false } };
  if (!selection) return [];
  const family = supplier ? "bgProductId" : "category";
  const lookup: PipelineStage.Lookup = { $lookup: {
    from: Product.collection.name, as: "candidates",
    let: { item: "$_id", company: "$company", family: "$" + family, vendor: "$bgVendorId",
      count: "$request.quantity", size: "$request.size", color: "$request.color" },
    pipeline: [
      { $match: {
        ...selection, status: "Available",
        $expr: { $and: [
          { $ne: ["$_id", "$$item"] }, { $eq: ["$company", "$$company"] },
          { $eq: ["$" + family, "$$family"] },
          ...(supplier ? [{ $eq: ["$bgVendorId", "$$vendor"] }] : []),
          { $gte: [{ $ifNull: ["$reservedQuantity", 0] }, 0] },
          { $gte: [{ $subtract: ["$stockQuantity", { $ifNull: ["$reservedQuantity", 0] }] }, "$$count"] },
          { $cond: [
            { $eq: ["$$size", null] },
            { $eq: [{ $size: { $ifNull: ["$sizes", []] } }, 0] },
            { $in: ["$$size", { $ifNull: ["$sizes", []] }] },
          ] },
        ] },
      } },
      { $addFields: { sameColor: { $in: ["$$color", { $ifNull: ["$colors", []] }] } } },
      { $sort: { sameColor: -1, _id: 1 } },
      { $limit: 6 },
      { $project: { title: 1, status: 1, colors: 1, sizes: 1, stockQuantity: 1, reservedQuantity: 1 } },
    ],
  } };
  return Product.aggregate<Options>([
    { $match: { _id: { $in: requests.map(row => row.source) }, company: { $type: "objectId" }, [family]: { $ne: null } } },
    // The same SKU may appear with different sizes or quantities. Keep each
    // request distinct and apply eligibility before limiting the candidate set.
    { $addFields: { request: { $filter: {
      input: { $literal: requests }, as: "need", cond: { $eq: ["$$need.source", "$_id"] },
    } } } },
    { $unwind: "$request" },
    lookup,
    { $project: { _id: "$request.line", candidates: 1 } },
  ]).option({ maxTimeMS: 5000 }).exec();
}

async function present(rows: Row[]) {
  const groups = await Promise.all([findOptions(rows, false), findOptions(rows, true)]);
  const options = new Map(groups.flat().map(entry => [String(entry._id), entry.candidates]));
  return rows.map(({ _id, products: line }) => ({
    orderId: String(_id), lineId: String(line._id), title: line.title || String(line.productId),
    quantity: line.quantity, color: line.color, size: line.size, reported: Boolean(line.shortageAt),
    requestedProductId: line.requestedProductId?.toString(), requestedTitle: line.requestedTitle,
    alternatives: line.shortageAt ? rankAlternatives(line, options.get(String(line._id)) ?? []) : [],
  }));
}

async function selected(context: Identity, args: Selection, merchant: boolean) {
  const rows = await loadRows(context, { orderId: objectId(args.orderId) }, merchant);
  const line = objectId(args.lineId);
  const row = rows.find(item => String(item.products._id) === line);
  if (!row) throw stale();
  return row;
}

function condition(row: Row) {
  const { _id, productId, shortageAt } = row.products;
  return { ...eligible, _id: row._id, updatedAt: row.updatedAt,
    products: { $elemMatch: { _id, productId, productType: "PHYSICAL" as const, shortageAt: shortageAt ?? null } } };
}

async function mark(_: unknown, args: Selection & { reported: boolean }, context: Identity) {
  const row = await selected(context, args, true);
  if (Boolean(row.products.shortageAt) === args.reported) return true;
  const change = args.reported ? { $set: { "products.$.shortageAt": new Date() } } :
    { $unset: { "products.$.shortageAt": 1, "products.$.requestedProductId": 1,
      "products.$.requestedTitle": 1, "products.$.requestedAt": 1 } };
  const result = await Order.updateOne(condition(row), change);
  if (result.modifiedCount !== 1) throw stale();
  return true;
}

async function request(_: unknown, args: Selection & { productId: string }, context: Identity) {
  const row = await selected(context, args, false);
  const id = objectId(args.productId);
  const [line] = await present([row]);
  const option = line.alternatives.find(item => item.productId === id);
  if (!option) throw stale();
  // Save a preference only. No replacement, repricing, reservation or charge.
  const result = await Order.updateOne({ ...condition(row), customer: requireCustomer(context) }, {
    $set: {
      "products.$.requestedProductId": asId(id),
      "products.$.requestedTitle": [option.title, option.size, option.color].filter(Boolean).join(" · "),
      "products.$.requestedAt": new Date(),
    },
  });
  if (result.matchedCount !== 1) throw stale();
  return true;
}

export const stockExceptionResolvers = {
  Query: {
    merchantStockLines: viewSales(editProducts(async (_: unknown, args: Lookup, context: Identity) =>
      present(await loadRows(context, args, true)))),
    myStockExceptions: async (_: unknown, args: { orderId: string }, context: Identity) =>
      present(await loadRows(context, { orderId: objectId(args.orderId) }, false)),
  },
  Mutation: {
    markStockException: viewSales(editProducts(mark)),
    requestAlternative: request,
  },
};
