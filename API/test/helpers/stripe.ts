import type { sessionParameters } from "../../Services/checkoutSession";

export type CheckoutParams = ReturnType<typeof sessionParameters>;
export type CheckoutOptions = { idempotencyKey: string };
export type CheckoutCall = { params: CheckoutParams; options: CheckoutOptions };
export type FakeSession = {
  id: string;
  url: string | null;
  status: string;
  payment_status: string;
  mode: string;
  payment_intent?: string;
  livemode: boolean;
  amount_total: number;
  currency: string;
  client_reference_id: string;
  metadata: CheckoutParams["metadata"];
  expires_at: number;
};

export function fakeSession(id: string, params: CheckoutParams): FakeSession {
  return {
    id, url: "https://checkout.stripe.com/c/pay/" + id, mode: "payment",
    status: "open", payment_status: "unpaid", livemode: false,
    amount_total: params.line_items.reduce((sum, item) => sum + item.price_data.unit_amount * item.quantity, 0),
    currency: params.line_items[0].price_data.currency, metadata: { ...params.metadata },
    client_reference_id: params.client_reference_id, expires_at: params.expires_at,
  };
}
