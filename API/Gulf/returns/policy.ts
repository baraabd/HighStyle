import { z } from "zod";
import { returnDeadline } from "../../Domain/exchange";
import { productId as identifier } from "../address";
import { carrier, scaleFor } from "../pricing";

import CustomError = require("../../Utilities/CustomError");
export function fail(message: string, statusCode = 409): never {
  throw new CustomError(message, statusCode);
}

export function checked<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) fail("Invalid or incomplete return details", 400);
  return result.data;
}

export { identifier };
const link = z.url({ protocol: /^https$/ }).max(2048).refine(raw => {
  if (!URL.canParse(raw)) return false;
  const url = new URL(raw);
  return !url.username && !url.password;
});
export const note = z.string().trim().max(1000).nullish().transform(value => value || "");
const minor = z.number().int().nonnegative();
export const returnFields = {
  orderId: identifier,
  quantity: z.number().int().positive(),
  reason: z.enum(["DEFECT", "WRONG", "SIZE", "CHANGE"]),
  note, evidence: z.array(link).max(3).nullish().transform(value => value ?? []),
};
export function sufficientEvidence(value: { reason: string; evidence: string[]; note: string }) {
  return !supplierFault(value.reason) || (value.evidence.length > 0 && value.note.length > 0);
}
export const requestInput = z.strictObject({
  ...returnFields, unused: z.literal(true), tags: z.literal(true), packaging: z.literal(true),
}).refine(sufficientEvidence);
export const shipmentInput = z.strictObject({
  orderId: identifier,
  carrier,
  trackingNumber: z.string().trim().toUpperCase().regex(/^(?=.*\d)[A-Z\d]{8,35}$/),
});
export const reviewInput = z.strictObject({
  orderId: identifier,
  action: z.enum(["APPROVE", "REJECT", "VERIFY", "RECEIVE", "INSPECT", "RETRY", "CONFIRM"]),
  rma: z.string().trim().max(120).nullish(),
  address: z.string().trim().max(1000).nullish(),
  labelUrl: z.union([link, z.literal("")]).nullish(),
  deductionMinor: minor.nullish().transform(value => value ?? 0),
  note,
});

export type Request = z.output<typeof requestInput>;
export type Review = z.output<typeof reviewInput>;
export type Shipment = z.output<typeof shipmentInput>;
export type Purchase = {
  orderStatus: string;
  paymentStatus: string;
  paymentIntentId?: string;
  paymentProvider: "STRIPE" | "TAP";
  paymentLive: boolean;
  amountMinor: number;
  currency: string;
  shippingMinor: number;
  refundedAmountMinor: number;
  deliveredAt?: Date;
  disputedAt?: Date;
  bgReturnable?: boolean;
  bgOrderId?: number;
  externalOrderId?: number;
  products: { quantity: number }[];
};

export { returnDeadline };

export function eligibility(order: Purchase, quantity: number, now: Date, expectedDeadline?: Date): Date {
  if (!order.bgOrderId || !order.externalOrderId || !order.deliveredAt ||
      !["DELIVERED", "COMPLETED"].includes(order.orderStatus) || order.deliveredAt > now) {
    fail("A confirmed delivery is required");
  }
  if (order.bgReturnable !== true) fail("Pre-owned and excluded products cannot be returned");
  if (order.paymentStatus !== "PAID" || order.disputedAt || order.refundedAmountMinor !== 0) {
    fail("The payment requires reconciliation");
  }
  if (!Number.isSafeInteger(quantity) || quantity <= 0 || order.products.length !== 1 ||
      !Number.isSafeInteger(order.products[0].quantity) || quantity > order.products[0].quantity) {
    fail("Invalid return quantity", 400);
  }
  const deadline = returnDeadline(order.deliveredAt);
  if (!(deadline > now)) fail("The 14-day return period has ended");
  if (expectedDeadline && deadline.getTime() !== expectedDeadline.getTime()) {
    fail("Return deadline does not match the confirmed delivery");
  }
  return deadline;
}

function supplierFault(reason: string): boolean {
  return reason === "WRONG" || reason === "DEFECT";
}

// Allocate the customer's paid amount, including tax. Original delivery is
// non-refundable for preference returns. Never subtract it twice.
export function refundAmount(order: Purchase, item: Pick<Request, "quantity" | "reason">, deduction: number) {
  const paid = order.amountMinor;
  const delivery = order.shippingMinor;
  const purchased = order.products[0]?.quantity;
  if (![paid, delivery, purchased, item.quantity, deduction].every(Number.isSafeInteger) ||
      delivery < 0 || delivery >= paid || item.quantity < 1 || purchased < item.quantity || deduction < 0) {
    fail("Invalid refund amounts");
  }
  const fault = supplierFault(item.reason);
  if (fault && deduction !== 0) fail("Supplier faults must not incur return charges", 400);
  const step = scaleFor(order.currency) / 100;
  if (deduction % step || paid % step || delivery % step) fail("Unsupported refund precision", 400);
  const attributable = fault ? paid : paid - delivery;
  const numerator = BigInt(attributable / step) * BigInt(item.quantity);
  const gross = Number((numerator + BigInt(purchased) / 2n) / BigInt(purchased)) * step;
  const amount = gross - deduction;
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > paid) fail("Invalid return deduction", 400);
  return amount;
}
