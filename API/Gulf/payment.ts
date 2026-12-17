import { Injectable } from "@nestjs/common";
import type Stripe from "stripe";
import { z } from "zod";
import { fail, identifier } from "./returns/policy";
import { TapProvider } from "./tap";
import type { SessionOrder } from "./checkout";

import { ensureCheckoutSession } from "../Services/checkoutSession";
import { getStripe, stripeCheckoutReady } from "../Services/stripeClient";

const payment = z.object({
  id: z.string(), status: z.literal("succeeded"), livemode: z.boolean(),
  amount_received: z.int().positive(), currency: z.string(),
  metadata: z.object({ orderId: identifier }),
});
const receipt = z.object({
  id: z.string().regex(/^re_[A-Za-z0-9_]+$/),
  amount: z.number().int().positive(),
  currency: z.string(),
  status: z.enum(["succeeded", "pending", "requires_action"]),
  payment_intent: z.string(),
  metadata: z.object({ highstyleReturn: z.string() }),
});

const refundList = z.object({ has_more: z.literal(false), data: z.array(z.unknown()).max(1) });

export type RefundCommand = {
  orderId: string;
  paidMinor: number;
  provider: "STRIPE" | "TAP";
  intent: string;
  amount: number;
  currency: string;
  reference: string;
  startedAt: Date;
  refundId?: string;
  allowCreate: boolean;
};

export type PaymentProvider = {
  assertConfigured(provider: SessionOrder["paymentProvider"]): void;
  start(order: SessionOrder): Promise<{ id: string; url: string }>;
  refund(command: RefundCommand): Promise<{ id: string; succeeded: boolean }>;
};

function validateReceipt(value: unknown, command: RefundCommand) {
  const result = receipt.safeParse(value);
  if (!result.success || result.data.currency !== command.currency || result.data.amount !== command.amount ||
      result.data.payment_intent !== command.intent || result.data.metadata.highstyleReturn !== command.reference ||
      (command.refundId && result.data.id !== command.refundId)) {
    fail("The refund requires provider reconciliation");
  }
  return { id: result.data.id, succeeded: result.data.status === "succeeded" };
}

async function verifyPayment(stripe: Stripe, command: RefundCommand) {
  const result = payment.safeParse(await stripe.paymentIntents.retrieve(command.intent));
  if (!result.success || result.data.metadata.orderId !== command.orderId ||
      result.data.livemode !== (process.env.STRIPE_MODE === "live") ||
      result.data.id !== command.intent || result.data.currency !== command.currency ||
      result.data.amount_received !== command.paidMinor) {
    fail("The original payment requires reconciliation");
  }
}

@Injectable()
export class PaymentService implements PaymentProvider {
  constructor(private readonly tap: TapProvider) {}

  assertConfigured(provider: SessionOrder["paymentProvider"]) {
    if (process.env.PAYMENTS_ENABLED !== "true") fail("Payments are unavailable", 503);
    if (provider === "TAP") return this.tap.assertConfigured();
    if (provider !== "STRIPE") fail("Verify the payment provider");
    if (!stripeCheckoutReady()) fail("Stripe checkout is unavailable", 503);
  }

  async start(order: SessionOrder) {
    this.assertConfigured(order.paymentProvider);
    if (order.paymentProvider === "TAP") return this.tap.start(order);
    const session = await ensureCheckoutSession(order, getStripe());
    if (session.status !== "open" || !session.url) fail("Session closed");
    return { id: session.id, url: session.url };
  }

  async refund(command: RefundCommand) {
    if (process.env.PAYMENTS_ENABLED !== "true") fail("Payments are unavailable", 503);
    if (command.provider === "TAP") return this.tap.refund(command);
    if (command.provider !== "STRIPE" || !/^pi_[a-zA-Z0-9_]+$/.test(command.intent)) fail("Verify the refund provider");
    if (!Number.isSafeInteger(command.amount) || command.amount <= 0 || command.amount > command.paidMinor ||
        !identifier.safeParse(command.reference).success ||
        (command.refundId != null && !receipt.shape.id.safeParse(command.refundId).success)) {
      fail("The refund requires provider reconciliation");
    }
    const stripe = getStripe();
    await verifyPayment(stripe, command);
    const { refunds } = stripe;
    if (command.refundId) {
      return validateReceipt(await refunds.retrieve(command.refundId), command);
    }
    // A previous response may have been lost. Never create a second refund
    // against a charge with other refunds or after Stripe can prune the key.
    const page = refundList.safeParse(await refunds.list({ payment_intent: command.intent, limit: 2 }));
    if (!page.success) fail("Existing refunds require reconciliation");
    const previous = page.data.data;
    if (previous.length === 1) return validateReceipt(previous[0], command);
    const age = Date.now() - command.startedAt.getTime();
    if (!command.allowCreate || !(age >= 0 && age < 23 * 60 * 60 * 1000)) {
      fail("Reconcile the refund with the provider before retrying");
    }
    const value = await refunds.create({
      payment_intent: command.intent,
      amount: command.amount,
      metadata: { highstyleReturn: command.reference },
    }, { idempotencyKey: "highstyle-return-" + command.reference });
    return validateReceipt(value, command);
  }
}
