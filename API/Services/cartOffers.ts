import type { ClientSession } from "mongoose";
import Coupon = require("../Model/couponModel");
import Order = require("../Model/orderModel");
import CustomError = require("../Utilities/CustomError");
import { digest } from "../Gulf/pricing";
import type { priceCart } from "./catalogPricing";

type Pricing = Awaited<ReturnType<typeof priceCart>>;
type Offer = { code: string; discountMinor: number };
type Usage = { _id: string; total: number; personal: number };
type Rule = {
  code: string;
  quantity: number;
  discountType: string;
  discountValue: number;
  restrictionProducts: readonly unknown[];
  minSpend?: number | null;
  maxSpend?: number | null;
  perCustomerLimit?: number | null;
  usageLimit?: number | null;
};

function hundredths(value: number) {
  const scaled = Math.round(value * 100);
  return Number.isSafeInteger(scaled) && scaled / 100 === value && scaled >= 0 ? scaled : null;
}

// A restricted promotion is offered only for baskets made entirely of qualifying
// products. Never advertise a code that cannot be honored at the payment minimum.
export function bestOffer(subtotal: number, ids: readonly string[], rules: Rule[], usage: Usage[]) {
  const used = new Map(usage.map(row => [row._id, row]));
  let best: Offer | null = null;
  for (const rule of rules) {
    const { total = 0, personal = 0 } = used.get(rule.code) ?? {};
    const limits = [rule.quantity, rule.usageLimit ?? 0, rule.perCustomerLimit ?? 0];
    if (limits.some(n => !Number.isSafeInteger(n) || n < 0) || total >= rule.quantity ||
        (rule.usageLimit && total >= rule.usageLimit) || (rule.perCustomerLimit && personal >= rule.perCustomerLimit)) continue;
    const min = hundredths(rule.minSpend ?? 0);
    const max = hundredths(rule.maxSpend ?? 0);
    const value = hundredths(rule.discountValue);
    if (min === null || max === null || value === null || subtotal < min || (max && subtotal > max)) continue;
    const allowed = new Set((rule.restrictionProducts ?? []).map(String));
    if (allowed.size && ids.some(id => !allowed.has(id))) continue;
    const discountMinor = rule.discountType === "fixed" ? value
      : rule.discountType === "percentage" && value <= 10_000 ? Math.round(subtotal * value / 10_000) : 0;
    if (discountMinor <= 0 || subtotal - discountMinor < 50) continue;
    if (!best || discountMinor > best.discountMinor || (discountMinor === best.discountMinor && rule.code < best.code)) {
      best = { code: rule.code, discountMinor };
    }
  }
  return best;
}

async function automaticOffer(priced: Pricing, customerId: string, session?: ClientSession) {
  // Existing vouchers can be private. Publishing a voucher requires explicit opt-in.
  const codes = [...new Set((process.env.HIGHSTYLE_AUTOMATIC_COUPONS ?? "").split(",").map(s => s.trim()).filter(Boolean))];
  if (!codes.length || codes.length > 100 || !priced.products.length) return null;
  const now = new Date();
  const rules = await Coupon.find({
    code: { $in: codes }, statusActive: true, startDate: { $lte: now }, endDate: { $gt: now }, quantity: { $gt: 0 },
  }).session(session ?? null).lean();
  if (!rules.length) return null;
  const query = Order.aggregate<Usage>([
    { $match: { couponApplied: true, appliedCouponCode: { $in: codes }, inventoryStatus: { $in: ["RESERVED", "COMMITTED"] } } },
    { $group: { _id: "$appliedCouponCode", total: { $sum: 1 },
      personal: { $sum: { $cond: [{ $eq: [{ $toString: "$customer" }, customerId] }, 1, 0] } } } },
  ]);
  if (session) query.session(session);
  const offer = bestOffer(priced.amountMinor, priced.products.map(p => p.ProductID), rules, await query);
  if (session && offer) {
    // All reservations for one voucher write the same record. Snapshot conflicts
    // restart the whole checkout, including the usage counts above.
    if (!session.inTransaction()) throw new Error("Offer reservation requires a transaction");
    const lock = await Coupon.updateOne({ code: offer.code, statusActive: true, endDate: { $gt: new Date() } },
      { $inc: { __v: 1 } }, { session });
    if (lock.modifiedCount !== 1) throw new CustomError("Promotion changed. Review your cart.", 409);
  }
  return offer;
}

export async function quoteCart(priced: Pricing, customerId: string, cartId: string, revision: number, session?: ClientSession) {
  const offer = await automaticOffer(priced, customerId, session);
  const quoteKey = digest({ customerId, cartId, revision, lines: priced.products, arrivals: priced.arrivals, offer });
  return { offer, quoteKey };
}

// Cumulative allocation makes the final penny deterministic even on multi-unit lines.
export function netLineTotals(gross: readonly number[], discount: number) {
  const sum = gross.reduce((n, value) => n + value, 0);
  if (!Number.isSafeInteger(discount) || discount < 0 || discount >= sum || sum > 99_999_999 ||
      gross.some(n => !Number.isSafeInteger(n) || n < 0)) throw new Error("Invalid order allocation");
  let subtotal = 0n;
  let previous = 0;
  return gross.map(amount => {
    subtotal += BigInt(amount);
    const allocated = Number(subtotal * BigInt(discount) / BigInt(sum));
    const net = amount - (allocated - previous);
    previous = allocated;
    return net;
  });
}
