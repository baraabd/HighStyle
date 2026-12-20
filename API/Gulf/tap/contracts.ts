import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { check, scaleFor } from "../pricing";

import { currencies } from "../../shared/catalogMoney.js";
export const currency = z.enum(Object.values(currencies));
export const orderId = z.string().regex(/^[a-f0-9]{24}$/);
export const chargeId = z.string().regex(/^chg_[A-Za-z0-9_]{1,120}$/);
export const refundId = z.string().regex(/^re_[A-Za-z0-9_]{1,120}$/);
const instant = z.union([z.string().regex(/^\d{10,16}$/), z.int().positive()]);
const gateway = z.string().max(256).nullish();
const core = {
  amount: z.number().positive().max(1_000_000),
  currency,
  status: z.string().regex(/^[A-Z_]{1,40}$/),
  live_mode: z.literal(false),
};
export const chargeSchema = z.object({
  ...core, object: z.literal("charge"), id: chargeId,
  reference: z.object({ order: orderId, transaction: z.string(), gateway, payment: gateway }),
  transaction: z.object({ created: instant, url: z.string().max(4096).nullish() }),
});
export const refundSchema = z.object({
  ...core, object: z.literal("refund"), id: refundId,
  charge_id: chargeId, created: instant,
  reference: z.object({ merchant: orderId, gateway, payment: gateway }),
});
const callback = z.discriminatedUnion("object", [chargeSchema, refundSchema]);
export type Charge = z.infer<typeof chargeSchema>;
export type Refund = z.infer<typeof refundSchema>;
export type OrderReference = { orderId: string; chargeId: string; amountMinor: number; currency: string };
export const tapEvent = z.strictObject({
  orderId, chargeId, amountMinor: z.int().positive(),
  currency: z.string().refine(value => currency.safeParse(value.toUpperCase()).success && value === value.toLowerCase()),
  id: z.string().min(1), state: z.enum(["CAPTURED", "AUTHORIZED", "FAILED", "REFUNDED"]),
  refundMinor: z.int().positive().optional(), refundId: refundId.optional(), returnId: orderId.optional(),
});
export type TapEvent = z.infer<typeof tapEvent>;

export function minor(value: Charge | Refund) {
  const scale = scaleFor(value.currency);
  const amount = Math.round(value.amount * scale);
  check(amount > 0 && amount / scale === value.amount, "Invalid Tap precision", 400);
  return amount;
}

export function verifiedCallback(value: unknown, signature: string, key: string) {
  const parsed = callback.safeParse(value);
  check(parsed.success && typeof signature === "string" && /^[a-f\d]{64}$/i.test(signature),
    "Invalid Tap callback");
  const event = parsed.data;
  const created = event.object === "charge" ? event.transaction.created : event.created;
  const scale = scaleFor(event.currency);
  const amount = (minor(event) / scale).toFixed(scale === 1000 ? 3 : 2);
  const message = "x_id" + event.id + "x_amount" + amount + "x_currency" + event.currency +
    "x_gateway_reference" + (event.reference.gateway ?? "") + "x_payment_reference" +
    (event.reference.payment ?? "") + "x_status" + event.status + "x_created" + created;
  const expected = createHmac("sha256", key).update(message).digest();
  check(timingSafeEqual(expected, Buffer.from(signature, "hex")), "Invalid Tap signature");
  return event;
}

export function matchedCharge(value: unknown, expected?: OrderReference) {
  const result = chargeSchema.safeParse(value);
  check(result.success, "Invalid Tap transaction", 503);
  const charge = result.data;
  const id = charge.reference.order;
  check(charge.reference.transaction === "hs_" + id && (!expected ||
    (id === expected.orderId && charge.id === expected.chargeId &&
     charge.currency.toLowerCase() === expected.currency && minor(charge) === expected.amountMinor)),
    "Tap transaction does not match checkout", 409);
  return charge;
}

export function reference(charge: Charge): OrderReference {
  return {
    orderId: charge.reference.order, chargeId: charge.id,
    amountMinor: minor(charge), currency: charge.currency.toLowerCase(),
  };
}
