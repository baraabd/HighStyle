import mongoose = require("mongoose");
import type { ClientSession } from "mongoose";
import Cart = require("../Model/cartModel");
import Order = require("../Model/orderModel");
import PhysicalProduct = require("../Model/physicalProductModel");
import Replenishment = require("../Model/replenishmentModel");
import CustomError = require("../Utilities/CustomError");
import { objectId } from "../Security/access";
import { availableQuantity } from "../Domain/inventory";
import { moneyMinor, quantity } from "./catalogPricing";
import { savePriced } from "./cart";

export type Selection = { orderId: string; lineId: string };
export type ChangePlan = { id: string; revision: number; action: "SKIP" | "DEFER" | "CANCEL" };
type Plan = InstanceType<typeof Replenishment>;

const day = 86_400_000;
const maxPlans = 100;
const transaction = { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } } as const;

export function nextCycle(due: Date, intervalDays: number, now: Date) {
  const period = intervalDays * day;
  // After downtime, prepare only one basket. Keep the original cadence.
  const cycles = Math.max(1, Math.floor((now.getTime() - due.getTime()) / period) + 1);
  return new Date(due.getTime() + cycles * period);
}

function variantAllowed(value: string, choices?: readonly string[]) {
  return choices?.length ? choices.includes(value) : !value;
}

export async function options(customer: string, orderId: string, session?: ClientSession) {
  const order = await Order.findOne({
    _id: objectId(orderId, "Order"), customer, exchange: { $exists: false }, bgOrderId: { $exists: false },
    paymentStatus: "PAID", amountMinor: { $gt: 0 }, disputedAt: null, orderStatus: { $in: ["DELIVERED", "COMPLETED"] },
  }).select("products").session(session ?? null).lean();
  if (!order) return [];

  const lines = order.products.filter(line => line.productType === "PHYSICAL" && line.productId && line._id);
  if (!lines.length) return [];
  const products = await PhysicalProduct.find({
    _id: { $in: lines.map(line => line.productId) }, tags: "consumable", bgProductId: { $exists: false }, status: "Available",
  }).select("title price discount sizes colors stockQuantity reservedQuantity").session(session ?? null).lean();
  const catalog = new Map(products.map(product => [String(product._id), product]));
  return lines.flatMap(line => {
    const productId = String(line.productId);
    const product = catalog.get(productId);
    if (!product) return [];
    const size = line.size ?? "";
    const color = line.color ?? "";
    const count = quantity(line.quantity);
    return [{
      lineId: String(line._id), productId, title: product.title, size, color, quantity: count,
      unitAmountMinor: moneyMinor(product.price, product.discount ?? 0),
      available: count <= availableQuantity(product) && variantAllowed(size, product.sizes) && variantAllowed(color, product.colors),
    }];
  });
}

async function selection(customer: string, { orderId, lineId }: Selection, session?: ClientSession) {
  const id = objectId(lineId, "Order line");
  const option = (await options(customer, orderId, session)).find(item => item.lineId === id);
  if (!option) throw new CustomError("No matching consumable purchase", 404);
  if (!option.available) throw new CustomError("This variant or quantity is unavailable", 409);
  return option;
}

function view(plan: Plan) {
  return {
    id: String(plan._id), orderId: String(plan.orderId), lineId: String(plan.lineId), productId: String(plan.productId),
    title: plan.title, color: plan.color, size: plan.size, quantity: plan.quantity,
    intervalDays: plan.intervalDays, nextAt: plan.nextAt.toISOString(), revision: plan.__v,
    status: plan.status, lastResult: plan.lastResult,
  };
}

export async function listPlans(customer: string) {
  const plans = await Replenishment.find({ customer, status: "ACTIVE" }).sort({ nextAt: 1 }).limit(maxPlans);
  return plans.map(view);
}

function duplicate(error: unknown) {
  return error instanceof Error && "code" in error && error.code === 11000;
}

export async function subscribe(customer: string, args: Selection & { intervalDays: number }, now = new Date()) {
  const { intervalDays, orderId } = args;
  if (![14, 30, 60, 90].includes(intervalDays)) throw new CustomError("Unsupported replenishment interval", 400);
  const item = await selection(customer, args);
  if (await Replenishment.countDocuments({ customer, status: "ACTIVE" }) >= maxPlans) {
    throw new CustomError("Too many active delivery plans", 409);
  }
  try {
    const plan = await Replenishment.create({
      customer, orderId, lineId: item.lineId, productId: item.productId, title: item.title,
      color: item.color, size: item.size, quantity: item.quantity, intervalDays, nextAt: nextCycle(now, intervalDays, now),
    });
    return view(plan);
  } catch (error) {
    if (duplicate(error)) throw new CustomError("A plan already exists for this variant", 409);
    throw error;
  }
}

export async function changePlan(customer: string, { id, revision, action }: ChangePlan, now = new Date()) {
  if (!Number.isSafeInteger(revision) || revision < 0 || !["SKIP", "DEFER", "CANCEL"].includes(action)) {
    throw new CustomError("Invalid change", 400);
  }
  const plan = await Replenishment.findOneAndUpdate({
    _id: objectId(id, "Plan"), customer, __v: revision, status: "ACTIVE",
    ...(action === "CANCEL" ? {} : { nextAt: { $gt: now } }),
  }, [{ $set: {
    __v: revision + 1,
    ...(action === "CANCEL" ? { status: "CANCELLED" } : {
      nextAt: { $add: ["$nextAt", { $multiply: [day, action === "DEFER" ? 7 : "$intervalDays"] }] },
    }),
  } }], { returnDocument: "after", updatePipeline: true });
  if (!plan) throw new CustomError("Plan unavailable or changed. Refresh and retry.", 409);
  return view(plan);
}

// A repeat click or a second unattended cycle must not stack quantities.
// Preserve all unrelated lines and existing quantities above the requested one.
async function prepareCart(customer: string, args: Selection, session: ClientSession) {
  const item = await selection(customer, args, session);
  const cart = await Cart.findOne({ userId: customer }).session(session) ?? new Cart({ userId: customer });
  if (await Order.exists({ activeCartKey: String(cart._id) }).session(session)) {
    throw new CustomError("Complete or cancel the pending checkout first", 409);
  }
  const lines = cart.products.map(line => line.toObject());
  const matching = lines.filter(line => String(line.ProductID) === item.productId &&
    (line.size ?? "") === item.size && (line.color ?? "") === item.color);
  const missing = item.quantity - matching.reduce((total, line) => total + line.quantity, 0);
  if (!matching.length) {
    return savePriced(cart, [...lines, {
      ProductID: item.productId, size: item.size, color: item.color, quantity: item.quantity,
    }], session);
  }
  if (missing > 0) matching[0].quantity += missing;
  return savePriced(cart, lines, session);
}

export async function reorder(customer: string, args: Selection) {
  try {
    return await mongoose.connection.transaction(session => prepareCart(customer, args, session), transaction);
  } catch (error) {
    if (duplicate(error)) throw new CustomError("Cart changed. Refresh and retry.", 409);
    throw error;
  }
}

// The due check, cart write and revision change commit together. A concurrent
// skip, cancellation or another worker causes MongoDB to re-evaluate the claim.
export async function runCycle(id: string, now: Date) {
  return mongoose.connection.transaction(async session => {
    // Take the write lock before a worker can create a customer's first cart.
    const plan = await Replenishment.findOneAndUpdate(
      { _id: id, status: "ACTIVE", nextAt: { $lte: now } },
      { $inc: { __v: 1 } }, { session, returnDocument: "after" },
    );
    if (!plan) return false;
    try {
      await prepareCart(String(plan.customer), { orderId: String(plan.orderId), lineId: String(plan.lineId) }, session);
      plan.lastResult = "IN_CART";
    } catch (error) {
      if (!(error instanceof CustomError) || ![400, 404, 409].includes(error.statusCode)) throw error;
      plan.lastResult = "UNAVAILABLE";
    }
    await Replenishment.updateOne({ _id: id }, {
      $set: { nextAt: nextCycle(plan.nextAt, plan.intervalDays, now), lastResult: plan.lastResult },
    }, { session });
    return true;
  }, transaction);
}
