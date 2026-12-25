import { z } from "zod";
import { code, cents, type Feature, type Db, RuleError } from "../core.ts";
import { market } from "./02.ts";
import { line } from "./14.ts";
const currencies = z.enum(["EUR", "SEK"]);
const klarna = new Set(["SE", "DE", "NL", "AT", "FI"]);
export function resolveEuPaymentMethods(
  country: string,
  currency: "EUR" | "SEK",
) {
  const countryCode = market.parse(country);
  if (currencies.parse(currency) !== (countryCode === "SE" ? "SEK" : "EUR"))
    throw new RuleError("Unsupported store currency for market");
  const enabledMethods = ["card", "apple_pay", "google_pay"];
  if (klarna.has(countryCode)) enabledMethods.push("klarna");
  return { countryCode, currency, enabledMethods };
}
const checkout = z.object({
  country: market,
  currency: currencies,
  orderId: code,
  customer: code,
  lines: z.array(line).min(1).max(100),
  action: z.enum(["preview", "createTestIntent"]),
});
const settings = z.object({
  vatBasisPoints: z.int().min(0).max(10000),
  shippingMinor: cents,
  minorPerEuro: z.int().positive().max(100000),
});
export async function prepareCheckout(
  db: Db,
  input: unknown,
  config: unknown,
  key?: string,
  request = fetch,
) {
  const data = checkout.parse(input);
  const methods = resolveEuPaymentMethods(data.country, data.currency);
  const terms = settings.parse(
    z.record(market, settings).parse(config)[data.country],
  );
  if (data.currency === "EUR" && terms.minorPerEuro !== 100)
    throw new RuleError("EUR exchange rate mismatch");
  let subtotal = 0;
  for (const item of data.lines) {
    const row = (
      await db.query<{ price: number }>(
        `SELECT price FROM prices p WHERE sku=$1 AND price>0 AND EXISTS (SELECT 1 FROM supplier_products s WHERE s.sku=p.sku AND s.approved AND s.available>=$2)`,
        [item.sku, item.quantity],
      )
    ).rows[0];
    if (!row)
      throw new RuleError("Missing approved price or stock for " + item.sku);
    subtotal = cents.parse(
      subtotal +
        Math.round((row.price * terms.minorPerEuro) / 100) * item.quantity,
    );
  }
  const net = cents.parse(subtotal + terms.shippingMinor);
  const vatMinor = Math.round((net * terms.vatBasisPoints) / 10000);
  const amount = z
    .int()
    .min(1)
    .max(99999999)
    .parse(net + vatMinor);
  const quote = {
    ...methods,
    subtotal,
    shippingMinor: terms.shippingMinor,
    vatMinor,
    amount,
  };
  if (data.action === "preview") return quote;
  if (!key?.startsWith("sk_test_"))
    throw new RuleError("Stripe test key required");
  const body = new URLSearchParams({
    amount: String(amount),
    currency: data.currency.toLowerCase(),
    "metadata[orderId]": data.orderId,
    "automatic_payment_methods[enabled]": "true",
  });
  const result = await request("https://api.stripe.com/v1/payment_intents", {
    method: "POST",
    redirect: "error",
    headers: {
      Authorization: "Bearer " + key,
      "Idempotency-Key": "highstyle-eu-" + data.orderId,
    },
    body,
    signal: AbortSignal.timeout(10000),
  });
  if (!result.ok) throw new RuleError("Stripe test request rejected");
  const intent = z
    .object({
      id: code,
      amount: z.literal(amount),
      currency: z.literal(data.currency.toLowerCase()),
      livemode: z.literal(false),
    })
    .parse(await result.json());
  const stored = await db.query(
    `INSERT INTO checkout_orders(id,intent,customer,amount,currency,buyer,lines) VALUES($1,$2,$3,$4,$5,$6,$7)
 ON CONFLICT(id) DO UPDATE SET intent=excluded.intent WHERE checkout_orders.intent=excluded.intent AND checkout_orders.customer=excluded.customer AND checkout_orders.buyer=excluded.buyer AND checkout_orders.lines=excluded.lines AND checkout_orders.amount=excluded.amount RETURNING id`,
    [
      data.orderId,
      intent.id,
      data.customer,
      amount,
      data.currency,
      data.country,
      JSON.stringify(data.lines),
    ],
  );
  if (!stored.rows.length) throw new RuleError("Order conflict");
  return { ...quote, intentId: intent.id };
}
export default {
  title: "Checkout quote",
  description:
    "Prices, tax and shipping are calculated locally. Methods are store preferences, subject to provider and device eligibility. Test mode only.",
  example: {
    country: "ES",
    currency: "EUR",
    orderId: "demo-1",
    customer: "demo",
    lines: [{ sku: "R1", quantity: 1 }],
    action: "preview",
  },
  async run(input, db) {
    if (!process.env.EU_MARKETS)
      throw new RuleError("Configure EU_MARKETS before quoting");
    return prepareCheckout(
      db,
      input,
      JSON.parse(process.env.EU_MARKETS),
      process.env.EU_STRIPE_TEST_KEY,
    );
  },
} satisfies Feature;
