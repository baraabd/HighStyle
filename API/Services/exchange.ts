import mongoose = require("mongoose");
import { z } from "zod";
import Order = require("../Model/orderModel");
import Product = require("../Model/physicalProductModel");
import { acceptsVariant, exchangePolicy } from "../Domain/exchange";
import { objectId } from "../Security/access";
import CustomError = require("../Utilities/CustomError");
import { commitInventory, reserveInventory } from "./inventory";

const variant = z.string().max(100).nullish().transform(value => value ?? "");
const request = z.strictObject({
  orderId: z.string().regex(/^[a-f0-9]{24}$/i),
  lineIndex: z.int().min(0).max(99),
  size: variant, color: variant,
  unused: z.literal(true), tags: z.literal(true), packaging: z.literal(true),
});
const productFields = "status bgProductId stockQuantity reservedQuantity sizes colors tags";

async function purchase(customer: string, orderId: string, session: mongoose.ClientSession | null = null) {
  const order = await Order.findOne({ customer, _id: objectId(orderId, "Order") }).session(session);
  if (!order) throw new CustomError("Order not found", 404);
  return order;
}

type Replacement = {
  _id: mongoose.Types.ObjectId;
  exchange?: { deadline: Date; status: string } | null;
};

function registered(lineIndex: number, replacement: Replacement) {
  return {
    lineIndex, eligible: false, reason: "EXCHANGED", sizes: [], colors: [],
    deadline: replacement.exchange?.deadline.toISOString(), replacementOrderId: String(replacement._id),
    returnStatus: replacement.exchange?.status,
  };
}

export async function exchangeOptions(customer: string, orderId: string) {
  const order = await purchase(customer, orderId);
  const ids = order.products.filter(line => line.productType === "PHYSICAL" && line.productId).map(line => line.productId);
  const [products, replacements] = await Promise.all([
    Product.find({ _id: { $in: ids } }).select(productFields).lean(),
    Order.find({ customer, "exchange.originalOrder": order._id }).select("exchange").lean(),
  ]);
  const catalog = new Map(products.map(product => [String(product._id), product]));
  const returns = new Map(replacements.map(replacement => [replacement.exchange?.lineIndex, replacement]));
  const now = new Date();
  return order.products.map((item, lineIndex) => {
    const existing = returns.get(lineIndex);
    if (existing) return registered(lineIndex, existing);
    const offer = exchangePolicy(order, item, catalog.get(String(item.productId)), now);
    return { ...offer, lineIndex, replacementOrderId: null, returnStatus: null, deadline: offer.deadline?.toISOString() };
  });
}

// A single unit of the same product can be exchanged per purchased line.
// The zero-balance replacement enters ordinary fulfillment immediately. It has
// no payment intent, receipt or refund, and the original is never re-stocked here.
export async function requestInstantExchange(customer: string, value: unknown) {
  const parsed = request.safeParse(value);
  if (!parsed.success) throw new CustomError("Confirm the item condition and replacement details", 400);
  const { orderId, lineIndex, size, color, ...condition } = parsed.data;
  return mongoose.connection.transaction(async session => {
    const order = await purchase(customer, orderId, session);
    const item = order.products[lineIndex];
    if (!item?.productId) throw new CustomError("Order item not found", 404);
    const existing = await Order.findOne({
      customer, "exchange.originalOrder": order._id, "exchange.lineIndex": lineIndex,
    }).session(session);
    if (existing) {
      if (existing.products[0]?.size !== size || existing.products[0]?.color !== color) {
        throw new CustomError("This item already has a different replacement", 409);
      }
      return registered(lineIndex, existing);
    }
    const product = await Product.findById(item.productId).select(productFields).session(session).lean();
    const now = new Date();
    const offer = exchangePolicy(order, item, product ?? undefined, now);
    if (!offer.eligible || !offer.deadline) throw new CustomError("Item is ineligible for instant exchange", 409);
    if (!acceptsVariant(offer, item, { size, color })) throw new CustomError("Choose a different available size or color", 400);

    // Serialize competing exchanges and settlement changes on the purchase.
    // A snapshot conflict retries the entire transaction, including all checks.
    const locked = await Order.updateOne({ _id: order._id, customer }, { $inc: { __v: 1 } }, { session, timestamps: false });
    if (locked.modifiedCount !== 1) throw new CustomError("Order changed, refresh and retry", 409);
    const replacement = new Order({
      customer, createdAt: now, shippingAddress: order.shippingAddress, currency: order.currency,
      exchange: { originalOrder: order._id, lineIndex, deadline: offer.deadline, ...condition },
      products: [{
        productId: item.productId, title: item.title, productType: "PHYSICAL", size, color,
        quantity: 1, unitAmountMinor: 0, totalAmountMinor: 0,
      }],
      finalTotal: 0, amountMinor: 0, paymentStatus: "PAID", paymentLive: order.paymentLive,
      orderStatus: "PENDING", inventoryStatus: "RESERVED", inventoryReservedAt: now,
    });
    await reserveInventory(replacement, session);
    await commitInventory(replacement, session);
    await replacement.save({ session });
    return registered(lineIndex, replacement);
  }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
}

export async function receiveExchangeReturn(staff: unknown, replacementOrderId: string) {
  const _id = objectId(replacementOrderId, "Replacement order");
  const received = await Order.findOneAndUpdate(
    { _id, "exchange.status": "REQUESTED" },
    { $set: { "exchange.status": "RECEIVED", "exchange.receivedAt": new Date(), "exchange.receivedBy": objectId(staff) } },
    { returnDocument: "after", runValidators: true },
  ) ?? await Order.findOne({ _id, "exchange.status": "RECEIVED" });
  if (!received?.exchange) throw new CustomError("Exchange return not found", 404);
  return received.exchange;
}
