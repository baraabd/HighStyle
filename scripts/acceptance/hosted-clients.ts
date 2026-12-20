import { setTimeout as delay } from 'node:timers/promises';

import { createRequire } from 'node:module';
const { z }: typeof import("zod") = createRequire(new URL('../../API/package.json', import.meta.url))('zod');
export type ClientConfig = { apiOrigin: string; storefrontOrigin: string; stripeKey?: string; vercelBypass?: string };
export type Customer = { id: string; email: string; token: string; password: string };
export type Product = { _id: string | import("mongoose").Types.ObjectId; title: string };
export type Clients = ReturnType<typeof hostedClients>;
const id = z.string().min(1);
const checkoutResult = z.object({order:id, paymentIntentClientSecret:id}).nullish();
const resultSchema = z.object({
  errors: z.array(z.object({ extensions: z.object({code:z.string()}).optional() })).optional(),
  data: z.object({
    loginCustomer: z.object({ customer: z.object({id}), token: id }).optional(),
    physicalProducts: z.object({ products: z.array(z.object({id, title:id, SKU:z.string().nullish(), availableQuantity:z.number()})) }).optional(),
    getCart: z.object({id, products:z.array(z.object({_id:id}))}).nullish(),
    physicalProduct: z.object({title:id}).nullish(),
    createCart: z.object({id, totalAmount:z.number()}).optional(),
    AddOrder: checkoutResult,
    startCartCheckout: checkoutResult,
  }).nullish(),
});
export function parseGraphql(value:unknown){
  const result = resultSchema.safeParse(value);
  ensure(result.success && (result.data.data || result.data.errors?.length), "Invalid GraphQL acceptance response");
  return result.data;
}
// Keep all signed event fields when replaying the original provider payload.
const stripeRow = z.looseObject({
  id, livemode:z.literal(false), metadata:z.record(z.string(),z.string()).nullish(),
  data:z.looseObject({object:z.looseObject({id, metadata:z.record(z.string(),z.string()).nullish()})}).optional(),
  url:z.string().nullish(), status:z.string().nullish(), enabled_events:z.array(z.string()).optional()
});
const stripeResponse = z.object({
  id:id.optional(), status:z.string().optional(), livemode:z.literal(false).optional(),
  payment_status:z.string().optional(), amount_total:z.number().int().nullish(), payment_intent:id.nullish(),
  currency:z.string().nullish(), data:z.array(stripeRow).optional(),
});
export type Paid = { id:string; amount_total:number; payment_intent:string };
export class AcceptanceError extends Error {}
export function ensure(condition: unknown, message: string): asserts condition {
  if (!condition) throw new AcceptanceError(message);
}

export async function poll<T>(read: () => PromiseLike<T>, predicate: (value:T)=>boolean, label: string, { timeout = 120_000, interval = 2_000 } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await read();
    if (value != null && predicate(value)) return value;
    await delay(interval);
  }
  throw new AcceptanceError(`Hosted acceptance timed out: ${label}`);
}

export function hostedClients(config: ClientConfig) {
  async function api(query: string, variables: Record<string,unknown> = {}, token?: string, { allowErrors = false } = {}) {
    const response = await fetch(`${config.apiOrigin}/graphql`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30_000),
      headers: { 'Content-Type': 'application/json', Origin: config.storefrontOrigin, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ query, variables }),
    });
    ensure(response.ok, `Staging GraphQL HTTP request failed (${response.status})`);
    const result = parseGraphql(await response.json());
    if (!allowErrors) ensure(!result.errors?.length, `Staging GraphQL operation failed (${result.errors?.[0]?.extensions?.code || 'unknown'})`);
    return result;
  }
  async function stripe(path: string, { method = 'GET', fields, idempotencyKey }: {method?: "GET"|"POST"; fields?: Record<string,string>; idempotencyKey?: string} = {}) {
    ensure(/^\/v1\//.test(path), 'Stripe acceptance request must use its fixed API origin');
    const response = await fetch(`https://api.stripe.com${path}`, {
      method, redirect: 'error', signal: AbortSignal.timeout(30_000),
      headers: { Authorization: `Bearer ${config.stripeKey}`, ...(fields ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}), ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
      ...(fields ? { body: new URLSearchParams(fields) } : {}),
    });
    ensure(response.ok, `Stripe test API request failed (${response.status}); inspect the test dashboard without exposing credentials`);
    const result = stripeResponse.safeParse(await response.json());
    ensure(result.success, 'A live Stripe object was returned; acceptance stopped');
    return result.data;
  }
  async function checkout(customer: Customer, cartId: string) {
    return api(`mutation HostedCheckout($customerId:ID!,$cartId:ID!,$shippingAddress:ShippingAddressInput!){AddOrder(customerId:$customerId,cartId:$cartId,shippingAddress:$shippingAddress,locale:"en"){order paymentIntentClientSecret}}`, {
      customerId: customer.id, cartId,
      shippingAddress: { street: '1 Test Street', city: 'Gothenburg', state: 'Vastra Gotaland', postalCode: '41101', country: 'Sweden' },
    }, customer.token, { allowErrors: true });
  }
  async function cancel(customer: Customer, orderId: string) {
    return api('mutation HostedCancel($orderId:ID!){cancelCheckout(orderId:$orderId){id paymentStatus orderStatus}}', { orderId }, customer.token);
  }
  return { api, stripe, checkout, cancel };
}
