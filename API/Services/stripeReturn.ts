import type Stripe from "stripe";
import { z } from "zod";
import { fail, identifier } from "../Gulf/returns/policy";
import { getStripe } from "./stripeClient";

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

const refundList = z.object({ has_more: z.literal(false), data: z.array(receipt).max(100) });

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

export type RefundedLine = { id: string; reference: string; amount: number };

/** A full supplier return or one of several independent line returns. */
export async function refundStripe(command: RefundCommand, prior: RefundedLine[] = []) {
  if (process.env.PAYMENTS_ENABLED !== "true") fail("Payments are unavailable", 503);
  if (command.provider !== "STRIPE" || !/^pi_[a-zA-Z0-9_]+$/.test(command.intent)) fail("Verify the refund provider");
  const previouslySettled = prior.reduce((sum, item) => sum + item.amount, 0);
  if (!Number.isSafeInteger(command.amount) || command.amount <= 0 ||
      !Number.isSafeInteger(previouslySettled) || command.amount + previouslySettled > command.paidMinor ||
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
  // Recover a lost response by return identity. Every other refund must match
  // a known, settled line. An incomplete list or unrelated refund stops writes.
  const page = refundList.safeParse(await refunds.list({
    payment_intent: command.intent, limit: Math.min(100, prior.length + 2),
  }));
  if (!page.success) fail("Existing refunds require reconciliation");
  const remaining = new Map(prior.map(item => [item.id, item]));
  let recovered: ReturnType<typeof validateReceipt> | undefined;
  for (const item of page.data.data) {
    const known = remaining.get(item.id);
    if (!known) {
      if (recovered) fail("Multiple refunds require reconciliation");
      recovered = validateReceipt(item, command);
      continue;
    }
    if (item.status !== "succeeded" || item.metadata.highstyleReturn !== known.reference ||
        item.currency !== command.currency || item.payment_intent !== command.intent || item.amount !== known.amount) {
      fail("Prior refunds require reconciliation");
    }
    remaining.delete(item.id);
  }
  if (remaining.size) fail("Missing prior refunds require reconciliation");
  if (recovered) return recovered;
  // Stripe can prune idempotency keys after 24 hours. Never blindly retry a
  // mutation past this cutoff, even if an operator requeues a stale task.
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
