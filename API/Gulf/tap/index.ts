import { Injectable } from "@nestjs/common";
import { z } from "zod";
import type { PaymentProvider, RefundCommand } from "../payment";
import { check, scaleFor } from "../pricing";
import { config, destination, fetchCharge, fetchRefund, request } from "./client";
import {
  chargeId, currency, matchedCharge, minor, orderId, reference, refundSchema, verifiedCallback,
  type Charge, type Refund, type TapEvent,
} from "./contracts";

const purchase = z.object({
  _id: z.coerce.string().pipe(orderId),
  paymentProvider: z.literal("TAP"),
  currency: z.string().toUpperCase().pipe(currency),
  amountMinor: z.int().positive().max(99_999_999),
});
const checkout = purchase.extend({
  recipientFirst: z.string().min(1).max(60), recipientLast: z.string().min(1).max(60),
  phone: z.string().regex(/^\+\d{10,13}$/), checkoutEmail: z.email(),
  checkoutSuccessUrl: z.url({ protocol: /^https?$/ }),
  paymentMethod: z.enum(["TAMARA", "TABBY"]).optional(),
  checkoutCreateStartedAt: z.date().optional(),
});
const reconcileOrder = purchase.extend({ checkoutSessionId: chargeId });
const terminal = new Set(["CANCELLED", "ABANDONED", "FAILED", "DECLINED", "RESTRICTED", "TIMEDOUT", "EXPIRED"]);

function withinRetryWindow(started: Date) {
  // Tap retains reference.idempotent for 24 hours. Leave margin for clock skew.
  const age = Date.now() - started.getTime();
  check(age >= 0 && age < 23 * 60 * 60 * 1000, "Manual Tap reconciliation required", 409);
}

async function settle(event: TapEvent) {
  const settlement: { applyTapEvent(event: TapEvent): Promise<unknown> } = require("../../Services/paymentSettlement");
  await settlement.applyTapEvent(event);
}

async function settleCharge(charge: Charge) {
  const state = terminal.has(charge.status) ? "FAILED" : charge.status;
  if (state === "CAPTURED" || state === "AUTHORIZED" || state === "FAILED") {
    await settle({ ...reference(charge), id: "tap_" + charge.id + "_" + state, state });
  }
}

async function settleRefund(refund: Refund, charge: Charge) {
  check(refund.charge_id === charge.id && refund.currency === charge.currency &&
    charge.status === "CAPTURED" && minor(refund) <= minor(charge), "Invalid Tap refund", 409);
  if (refund.status === "REFUNDED") {
    await settle({
      ...reference(charge), id: "tap_" + refund.id + "_REFUNDED", state: "REFUNDED",
      refundId: refund.id, refundMinor: minor(refund), returnId: refund.reference.merchant,
    });
  }
}

async function createRefund(command: RefundCommand, charge: Charge) {
  check(command.allowCreate, "Reconcile the refund before retrying", 409);
  withinRetryWindow(command.startedAt);
  const reference = { merchant: command.reference, idempotent: "hs_return_" + command.reference };
  const response = refundSchema.safeParse(await request("refunds/", {
    charge_id: command.intent, amount: command.amount / scaleFor(command.currency),
    currency: charge.currency, reason: "requested_by_customer", reference,
    post: { url: config().TAP_WEBHOOK_URL },
  }));
  check(response.success && response.data.charge_id === command.intent &&
    response.data.reference.merchant === command.reference && response.data.currency === charge.currency &&
    minor(response.data) === command.amount, "Tap refund requires reconciliation", 503);
  return response.data.id;
}

@Injectable()
export class TapProvider implements PaymentProvider {
  assertConfigured(): void { config(); }

  async start(order: unknown): Promise<{ id: string; url: string }> {
    const settings = config();
    const parsed = checkout.safeParse(order);
    check(parsed.success, "Invalid Tap checkout");
    const payment = parsed.data;
    if (payment.checkoutCreateStartedAt) withinRetryWindow(payment.checkoutCreateStartedAt);
    const redirect = new URL(payment.checkoutSuccessUrl);
    const sources = { TAMARA: "src_tamara", TABBY: "src_tabby.installement" };
    const source = payment.paymentMethod ? sources[payment.paymentMethod] : "src_all";
    const transaction = "hs_" + payment._id;
    const value = await request("charges/", {
      amount: payment.amountMinor / scaleFor(payment.currency),
      currency: payment.currency, customer_initiated: true, threeDSecure: true, save_card: false,
      source: { id: source },
      reference: { order: payment._id, transaction, idempotent: transaction },
      customer: {
        first_name: payment.recipientFirst, last_name: payment.recipientLast, email: payment.checkoutEmail,
        phone: { country_code: payment.phone.slice(1, 4), number: payment.phone.slice(4) },
      },
      post: { url: settings.TAP_WEBHOOK_URL }, redirect: { url: redirect.href },
    }, redirect.pathname.startsWith("/ar/") ? "ar" : "en");
    const charge = matchedCharge(value);
    check(charge.status === "INITIATED" && charge.reference.order === payment._id &&
      charge.currency === payment.currency && minor(charge) === payment.amountMinor,
      "Tap checkout requires reconciliation", 409);
    return { id: charge.id, url: destination(charge.transaction.url) };
  }

  async reconcile(order: unknown): Promise<void> {
    const parsed = reconcileOrder.safeParse(order);
    check(parsed.success, "Missing Tap checkout reference", 409);
    const payment = parsed.data;
    const charge = await fetchCharge(payment.checkoutSessionId);
    check(charge.reference.order === payment._id && charge.currency === payment.currency &&
      minor(charge) === payment.amountMinor, "Tap transaction does not match checkout", 409);
    await settleCharge(charge);
  }

  async webhook(payload: unknown, hash: string): Promise<void> {
    const event = verifiedCallback(payload, hash, config().TAP_SECRET_KEY);
    // Tap signs selected fields. Always re-fetch before trusting order or refund references.
    if (event.object === "charge") {
      const current = matchedCharge(await fetchCharge(event.id), reference(event));
      check(current.status === event.status, "Tap status requires reconciliation", 409);
      await settleCharge(current);
      return;
    }
    const refund = await fetchRefund(event.id);
    check(refund.charge_id === event.charge_id && refund.status === event.status &&
      refund.reference.merchant === event.reference.merchant && minor(refund) === minor(event) &&
      refund.currency === event.currency, "Tap refund mismatch", 409);
    await settleRefund(refund, await fetchCharge(refund.charge_id));
  }

  async refund(command: RefundCommand) {
    check(command.provider === "TAP" && orderId.safeParse(command.reference).success &&
      Number.isSafeInteger(command.amount) && command.amount > 0, "Invalid Tap refund");
    const charge = await fetchCharge(command.intent);
    check(command.orderId === charge.reference.order && charge.currency.toLowerCase() === command.currency &&
      charge.status === "CAPTURED" && minor(charge) === command.paidMinor && command.amount <= command.paidMinor,
      "Tap refund does not match original payment", 409);
    const id = command.refundId ?? await createRefund(command, charge);
    const refund = await fetchRefund(id);
    check(refund.reference.merchant === command.reference && minor(refund) === command.amount &&
      ["REFUNDED", "ACCEPTED", "PENDING"].includes(refund.status),
      "Tap refund requires reconciliation", 409);
    await settleRefund(refund, charge);
    return { id, succeeded: refund.status === "REFUNDED" };
  }
}
