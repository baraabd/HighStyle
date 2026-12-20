import type Stripe from "stripe";
import { z } from "zod";
import Order = require("../Model/orderModel");
import CustomError = require("../Utilities/CustomError");
import { checkoutReady } from "../Gulf/pricing";

type Purchase = InstanceType<typeof Order>;
type Binding = { _id: unknown; customer?: unknown; currency: string; amountMinor?: number | null };

const sessionSchema = z.object({
  id: z.string().regex(/^cs_[A-Za-z0-9_]+$/), mode: z.literal("payment"),
  status: z.enum(["open", "complete", "expired"]), payment_status: z.enum(["paid", "unpaid"]),
  livemode: z.boolean(), amount_total: z.int().positive(), currency: z.string(),
  client_reference_id: z.string(), metadata: z.object({ orderId: z.string(), customerId: z.string() }),
  url: z.string().startsWith("https://checkout.stripe.com/").nullish(),
  payment_intent: z.union([z.string(), z.object({ id: z.string() })]).nullish(),
});
export type CheckoutSnapshot = z.infer<typeof sessionSchema>;

export type CheckoutClient = { checkout: { sessions: {
  create(params: ReturnType<typeof sessionParameters>, options: { idempotencyKey: string }): Promise<unknown>;
  retrieve?(id: string): Promise<unknown>;
  expire?(id: string): Promise<unknown>;
  list?(params: Stripe.Checkout.SessionListParams): Promise<unknown>;
} } };

function sessionParameters(order: Purchase) {
  if (order.paymentProvider === "TAP") throw new CustomError("Provider mismatch", 409);
  if (!order.checkoutExpiresAt || !order.checkoutSuccessUrl || !order.checkoutCancelUrl || !order.customer) {
    throw new CustomError("Checkout details are incomplete", 409);
  }
  function line(name: string, unit_amount: number, quantity = 1) {
    return { price_data: { currency: order.currency, product_data: { name }, unit_amount }, quantity };
  }
  const lines = order.products.map(item => {
    if (item.unitAmountMinor == null) throw new CustomError("Missing product price", 409);
    const name = [item.title, item.color, item.size].filter(Boolean).join(" · ").slice(0, 500);
    if (order.couponApplied) {
      const net = item.totalAmountMinor;
      if (net == null || !Number.isSafeInteger(net) || net < 0 || net > item.unitAmountMinor * item.quantity) {
        throw new CustomError("Invalid discounted order line", 409);
      }
      // A remainder cannot be rounded per unit. Charge this order line as a set.
      return net % item.quantity === 0 ? line(name, net / item.quantity, item.quantity)
        : line((item.quantity + " × " + name).slice(0, 500), net);
    }
    return line(name, item.unitAmountMinor, item.quantity);
  });
  if (order.bgOrderId) {
    if (order.shippingMinor && order.shippingMinor > 0) lines.push(line("International shipping", order.shippingMinor));
    if (order.deliveryTerms === "DDP") {
      if (order.dutyMinor && order.dutyMinor > 0) lines.push(line("Duties", order.dutyMinor));
      if (order.taxMinor && order.taxMinor > 0) lines.push(line("Tax", order.taxMinor));
    }
  }
  const metadata = { orderId: String(order._id), customerId: String(order.customer) };
  return {
    mode: "payment", allowed_payment_method_types: ["card"], customer_email: order.checkoutEmail ?? undefined,
    adaptive_pricing: { enabled: false }, client_reference_id: metadata.orderId,
    success_url: order.checkoutSuccessUrl, cancel_url: order.checkoutCancelUrl,
    expires_at: Math.floor(order.checkoutExpiresAt.getTime() / 1000), line_items: lines,
    metadata, payment_intent_data: { metadata },
  } satisfies Stripe.Checkout.SessionCreateParams;
}

function assertCheckoutSession(order: Binding, value: unknown): CheckoutSnapshot {
  const result = sessionSchema.safeParse(value);
  if (!result.success) throw new CustomError("Payment provider returned an invalid session", 502);
  const checkout = result.data;
  if (checkout.livemode !== (process.env.STRIPE_MODE === "live")) throw new CustomError("Payment mode mismatch", 502);
  if (checkout.amount_total !== order.amountMinor || checkout.currency !== order.currency ||
      checkout.client_reference_id !== String(order._id) || checkout.metadata.orderId !== String(order._id) ||
      checkout.metadata.customerId !== String(order.customer)) throw new CustomError("Payment provider response does not match this order", 502);
  if (checkout.status === "open" && !checkout.url) throw new CustomError("Payment provider returned no checkout URL", 502);
  return checkout;
}

async function attachCheckoutSession(order: Purchase, value: unknown) {
  const checkout = assertCheckoutSession(order, value);
  if (!order.reservationExpiresAt) throw new CustomError("Missing reservation expiry", 409);
  const update = {
    checkoutSessionId: checkout.id, ...(checkout.url ? { checkoutUrl: checkout.url } : {}),
    reservationCheckAfter: new Date(Math.min(order.reservationExpiresAt.getTime(), Date.now() + 120_000)),
  };
  const result = await Order.updateOne({
    _id: order._id, inventoryStatus: "RESERVED", paymentStatus: "PENDING",
    $or: [{ checkoutSessionId: { $exists: false } }, { checkoutSessionId: checkout.id }],
  }, { $set: update });
  // A signed webhook can commit after another request attached this same session.
  if (!result.matchedCount && !await Order.exists({ _id: order._id, checkoutSessionId: checkout.id })) {
    throw new CustomError("Checkout state changed; refresh and retry", 409);
  }
  return checkout;
}

const sessionPage = z.object({
  data: z.array(z.looseObject({
    id: z.string(), client_reference_id: z.string().nullish(), metadata: z.looseObject({ orderId: z.string().optional() }).nullish(),
  })).max(100),
  has_more: z.boolean(),
});

async function findUnlinkedSession(order: Purchase, stripe: CheckoutClient) {
  if (!order.inventoryReservedAt || !order.checkoutExpiresAt || !stripe.checkout.sessions.list) {
    throw new CustomError("Payment reconciliation is unavailable", 503);
  }
  const created = {
    gte: Math.floor(order.inventoryReservedAt.getTime() / 1000) - 60,
    lte: Math.floor(order.checkoutExpiresAt.getTime() / 1000) + 60,
  };
  let cursor: string | undefined;
  // Bound work during outages. Exceeding the bound leaves stock held for review.
  for (let page = 0; page < 10; page++) {
    const response = sessionPage.safeParse(await stripe.checkout.sessions.list({
      created, limit: 100, ...(cursor ? { starting_after: cursor } : {}),
    }));
    if (!response.success) throw new CustomError("Payment reconciliation is unavailable", 503);
    const { data, has_more } = response.data;
    const matches = data.filter(item => item.client_reference_id === String(order._id) && item.metadata?.orderId === String(order._id));
    if (matches.length > 1) throw new CustomError("Multiple provider sessions require reconciliation", 503);
    if (matches.length) return attachCheckoutSession(order, matches[0]);
    if (!has_more) return null;
    cursor = data.at(-1)?.id;
    if (!cursor) break;
  }
  throw new CustomError("Provider reconciliation exceeded its bounded scan", 503);
}

export async function resolveCheckoutSession(order: Purchase, stripe: CheckoutClient, now: Date) {
  if (order.bgOrderId && order.checkoutLive !== (process.env.STRIPE_MODE === "live")) {
    throw new CustomError("Checkout mode mismatch", 409);
  }
  if (order.checkoutSessionId) {
    if (!stripe.checkout.sessions.retrieve) throw new CustomError("Payment reconciliation is unavailable", 503);
    const checkout = assertCheckoutSession(order, await stripe.checkout.sessions.retrieve(order.checkoutSessionId));
    if (checkout.id !== order.checkoutSessionId) throw new CustomError("Payment provider returned a different checkout", 502);
    return checkout;
  }
  // Recover an uncertain response after the fixed creation window. Never extend expires_at on retry.
  if (!order.checkoutExpiresAt) throw new CustomError("Missing checkout expiry", 409);
  if (order.checkoutExpiresAt.getTime() - now.getTime() <= 31 * 60_000) return findUnlinkedSession(order, stripe);
  if (order.bgOrderId && !checkoutReady()) throw new CustomError("Supplier fulfillment is unavailable", 503);
  const current = await Order.updateOne({ _id: order._id, inventoryStatus: "RESERVED", paymentStatus: "PENDING" },
    { $min: { checkoutCreateStartedAt: now } });
  if (!current.matchedCount) throw new CustomError("Checkout state changed; refresh and retry", 409);
  // A timeout is ambiguous. Leave stock held and reuse this key after the stock transaction commits.
  const checkout = await stripe.checkout.sessions.create(sessionParameters(order), { idempotencyKey: `highstyle-checkout-${order._id}` });
  return attachCheckoutSession(order, checkout);
}

async function ensureCheckoutSession(order: Purchase, stripe: CheckoutClient, now = new Date()) {
  const checkout = await resolveCheckoutSession(order, stripe, now);
  if (!checkout) throw new CustomError("Checkout is awaiting provider reconciliation. Please retry shortly.", 503);
  return checkout;
}

export { ensureCheckoutSession, sessionParameters, assertCheckoutSession };
