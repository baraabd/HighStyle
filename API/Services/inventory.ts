import type { ClientSession } from "mongoose";
import type Order = require("../Model/orderModel");
import CustomError = require("../Utilities/CustomError");
import { objectId } from "../Security/access";
import Product = require("../Model/physicalProductModel");

import { availableQuantity } from "../Domain/inventory";

type InventoryOrder = InstanceType<typeof Order>;
type StockLine = { productType?: string | null; productId?: unknown; quantity: number; color?: string | null; size?: string | null };
type SupplierStock = {
  sku: Required<Pick<InstanceType<typeof Product>, "_id" | "company" | "SKU" | "bgRunId" | "bgCostCents" |
    "bgProductId" | "bgVariationId" | "bgVendorId">>;
  verifiedStock: number;
};

function physicalQuantities(products: readonly StockLine[]) {
  const totals = new Map<string, number>();
  for (const product of products) {
    if (product.productType !== "PHYSICAL") continue;
    const id = objectId(product.productId, "Product");
    if (!Number.isSafeInteger(product.quantity) || product.quantity <= 0) throw new CustomError("Invalid inventory quantity", 400);
    const total = (totals.get(id) || 0) + product.quantity;
    if (!Number.isSafeInteger(total) || total > 9900) throw new CustomError("Invalid inventory quantity", 400);
    totals.set(id, total);
  }
  // A stable write order reduces contention between overlapping multi-item carts.
  return [...totals.entries()].sort(([a], [b]) => a.localeCompare(b));
}

function requireTransaction(session?: ClientSession): asserts session is ClientSession {
  if (!session?.inTransaction()) throw new Error("Inventory changes require a MongoDB transaction");
}

async function reserveInventory(order: { products: readonly StockLine[] }, session?: ClientSession, supplier?: SupplierStock) {
  requireTransaction(session);
  const sku = supplier?.sku;
  const identity = sku ? {
    company: sku.company, SKU: sku.SKU, bgRunId: sku.bgRunId, bgCostCents: sku.bgCostCents,
    bgProductId: sku.bgProductId, bgVariationId: sku.bgVariationId, bgVendorId: sku.bgVendorId,
  } : { bgProductId: { $exists: false } };
  // Both the local snapshot and the latest supplier count must cover all active holds.
  const ceiling = supplier ? { $min: ["$stockQuantity",
    { $subtract: [supplier.verifiedStock, { $ifNull: ["$bgSold", 0] }] }] } : "$stockQuantity";
  for (const [id, quantity] of physicalQuantities(order.products)) {
    if (supplier && (id !== String(supplier.sku._id) || !Number.isSafeInteger(supplier.verifiedStock))) {
      throw new CustomError("Invalid supplier stock confirmation", 409);
    }
    const result = await Product.updateOne({
      _id: id, status: "Available", ...identity,
      $expr: { $gte: [{ $subtract: [ceiling, { $ifNull: ["$reservedQuantity", 0] }] }, quantity] },
    }, { $inc: { reservedQuantity: quantity, __v: 1 } }, { session });
    if (result.modifiedCount !== 1) throw new CustomError("An item no longer has enough available stock. Please review your cart.", 409);
  }
}

async function commitInventory(order: InventoryOrder, session: ClientSession) {
  requireTransaction(session);
  if (order.inventoryStatus === "COMMITTED") return false;
  if (order.inventoryStatus !== "RESERVED") throw new CustomError("Inventory reconciliation is required before accepting this payment", 503);
  for (const [id, quantity] of physicalQuantities(order.products)) {
    const result = await Product.updateOne({ _id: id, stockQuantity: { $gte: quantity }, reservedQuantity: { $gte: quantity } },
      { $inc: { stockQuantity: -quantity, reservedQuantity: -quantity, __v: 1, ...(order.bgOrderId && order.paymentLive ? { bgSold: quantity } : {}) } }, { session });
    if (result.modifiedCount !== 1) throw new CustomError("Inventory reservation could not be committed", 503);
  }
  order.inventoryStatus = "COMMITTED";
  order.inventoryCommittedAt = new Date();
  order.activeCartKey = undefined;
  return true;
}

async function releaseInventory(order: InventoryOrder, session: ClientSession, reason: string) {
  requireTransaction(session);
  if (["RELEASED", "COMMITTED"].includes(order.inventoryStatus)) return false;
  if (order.inventoryStatus !== "RESERVED") throw new CustomError("Legacy inventory requires reconciliation", 503);
  for (const [id, quantity] of physicalQuantities(order.products)) {
    const result = await Product.updateOne({ _id: id, reservedQuantity: { $gte: quantity } },
      { $inc: { reservedQuantity: -quantity, __v: 1 } }, { session });
    if (result.modifiedCount !== 1) throw new CustomError("Inventory reservation could not be released", 503);
  }
  order.inventoryStatus = "RELEASED";
  order.inventoryReleasedAt = new Date();
  order.inventoryReleaseReason = reason;
  order.activeCartKey = undefined;
  return true;
}

export { availableQuantity, physicalQuantities, reserveInventory, commitInventory, releaseInventory };
