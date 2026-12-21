import { Injectable } from "@nestjs/common";
import { fail } from "./returns/policy";
import { refundStripe, type RefundCommand } from "../Services/stripeReturn";
export type { RefundCommand };
import { TapProvider } from "./tap";
import type { SessionOrder } from "./checkout";

import { ensureCheckoutSession } from "../Services/checkoutSession";
import { getStripe, stripeCheckoutReady } from "../Services/stripeClient";

export type PaymentProvider = {
  assertConfigured(provider: SessionOrder["paymentProvider"]): void;
  start(order: SessionOrder): Promise<{ id: string; url: string }>;
  refund(command: RefundCommand): Promise<{ id: string; succeeded: boolean }>;
};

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
    return refundStripe(command);
  }
}
