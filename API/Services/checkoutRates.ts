import { z } from "zod";

// Display only. The USD ledger and processor must never depend on an FX preview.
const quote = z.strictObject({
  asOf: z.iso.datetime(),
  perUsd: z.record(z.string().regex(/^[A-Z]{3}$/), z.number().positive().max(1_000_000)),
});
const maxAge = 72 * 60 * 60 * 1000;

export function checkoutRates(source = process.env.CHECKOUT_DISPLAY_RATES, now = Date.now()) {
  if (!source || source.length > 8192) return [];
  let data: unknown;
  try { data = JSON.parse(source); } catch { return []; }
  const parsed = quote.safeParse(data);
  if (!parsed.success) return [];
  const { asOf, perUsd } = parsed.data;
  const age = now - Date.parse(asOf);
  if (!Number.isFinite(age) || age < 0 || age > maxAge) return [];
  return Object.entries(perUsd).filter(([code]) => code !== "USD")
    .map(([currency, value]) => ({ currency, perUsd: value, asOf }));
}
