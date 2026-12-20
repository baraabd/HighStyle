import Customer = require("../Model/customerModel");
import Order = require("../Model/orderModel");
import PhysicalProduct = require("../Model/physicalProductModel");
import ReturnRequest = require("../Model/returnRequestModel");
import type { OrderStatus } from "../Domain/commerceContracts";
import type { Preferences, Purchases, Suggestion } from "../Domain/account";
import CustomError = require("../Utilities/CustomError");

const settled = ["PAID", "PARTIALLY_REFUNDED", "REFUNDED"] as const;
const delivered: OrderStatus[] = ["DELIVERED", "COMPLETED"];
const payableOrders = () => ({ $in: [...settled] });
const preferenceProjection = "recommendations personalizedAds deliveryUpdates";
const pageSize = 10;

export function preferenceValues(record: Partial<Preferences>): Preferences {
  return {
    recommendations: record.recommendations === true,
    personalizedAds: record.personalizedAds === true,
    deliveryUpdates: record.deliveryUpdates !== false,
  };
}

export async function preferences(customer: string, change?: { key: keyof Preferences; value: boolean }) {
  const account = change
    ? await Customer.findOneAndUpdate({ _id: customer }, {
      $set: { [change.key]: change.value, preferencesUpdatedAt: new Date() },
    }, { returnDocument: "after", runValidators: true }).select(preferenceProjection).lean()
    : await Customer.findById(customer).select(preferenceProjection).lean();
  if (!account) throw new CustomError("Customer not found", 404);
  return preferenceValues(account);
}

export async function suggestions(customer: string): Promise<Suggestion[]> {
  // Check consent on every read, including stale tabs and direct API calls.
  if (!(await preferences(customer)).recommendations) return [];
  const recent = await Order.find({
    customer, paymentStatus: "PAID", bgOrderId: { $exists: false }, orderStatus: { $ne: "CANCELED" },
  }).select("products.productId products.productType").sort({ createdAt: -1 }).limit(5).lean();
  const ids = recent.flatMap(order => order.products.flatMap(item =>
    item.productType === "PHYSICAL" && item.productId ? [item.productId] : []));
  if (!ids.length) return [];
  const categories = await PhysicalProduct.distinct("category", { _id: { $in: ids } });
  if (!categories.length) return [];
  const rows = await PhysicalProduct.find({
    _id: { $nin: ids }, status: "Available", category: { $in: categories }, bgProductId: { $exists: false },
    $expr: { $gt: ["$stockQuantity", { $ifNull: ["$reservedQuantity", 0] }] },
  }).sort({ createdAt: -1, _id: -1 }).limit(3).select("title").lean();
  return rows.map(row => ({ id: String(row._id), title: row.title }));
}

export async function purchases(customer: string, orderId?: string, before?: string): Promise<Purchases> {
  const selection = orderId ? { _id: orderId } : before ? { _id: { $lt: before } } : {};
  const records = await Order.find({ customer, paymentStatus: payableOrders(), ...selection })
    .select("createdAt paymentStatus orderStatus finalTotal currency refundedAmountMinor products bgOrderId customerReceivedAt")
    .sort({ _id: -1 }).limit(pageSize + 1).lean();
  const rows = records.slice(0, pageSize);
  const claims = rows.length ? await ReturnRequest.find({ order: { $in: rows.map(row => row._id) } })
    .select("order status").lean() : [];
  const returns = new Map(claims.map(claim => [String(claim.order), claim.status]));
  return {
    purchases: rows.map(row => ({
      id: String(row._id), createdAt: row.createdAt?.toISOString() ?? "",
      paymentStatus: row.paymentStatus, orderStatus: row.orderStatus,
      currency: row.currency?.toUpperCase() ?? "USD", total: row.finalTotal ?? null,
      refundedMinor: row.refundedAmountMinor ?? 0,
      gulf: row.bgOrderId != null, returnStatus: returns.get(String(row._id)) ?? null,
      receivedAt: row.customerReceivedAt?.toISOString() ?? null,
      items: (row.products ?? []).map(item => ({
        id: "_id" in item && item._id ? String(item._id) : null,
        title: item.title || String(item.productId ?? "—"), quantity: item.quantity,
        variant: [item.color, item.size].filter(Boolean).join(" / "),
        totalMinor: item.totalAmountMinor ?? null,
        warrantyReminder: item.warrantyReminder?.toISOString().slice(0, 10) ?? null,
      })),
    })),
    next: records.length > pageSize ? String(rows[pageSize - 1]._id) : null,
  };
}

export async function acknowledge(customer: string, orderId: string) {
  // Acknowledgement is independent from carrier events, payment and return deadlines.
  const owner = {
    _id: orderId, customer, orderStatus: { $in: delivered },
    paymentStatus: payableOrders(),
  };
  const write = await Order.updateOne({ ...owner, customerReceivedAt: null },
    { $set: { customerReceivedAt: new Date() } }, { timestamps: false });
  if (!write.matchedCount && !await Order.exists({ ...owner, customerReceivedAt: { $ne: null } })) {
    throw new CustomError("Delivered order not found", 404);
  }
}

export async function updateWarranty(customer: string, orderId: string, lineId: string, date: string | null) {
  const field = "products.$.warrantyReminder";
  const change = date ? { $set: { [field]: new Date(date) } } : { $unset: { [field]: 1 } };
  const result = await Order.updateOne({
    _id: orderId, customer, paymentStatus: payableOrders(), "products._id": lineId,
  }, change, { runValidators: true, timestamps: false });
  if (!result.matchedCount) throw new CustomError("Purchased item not found", 404);
}
