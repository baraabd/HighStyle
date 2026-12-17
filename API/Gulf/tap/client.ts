import { z } from "zod";
import { check } from "../pricing";
import { chargeId, matchedCharge, refundId, refundSchema } from "./contracts";

const configuration = z.object({
  PAYMENTS_ENABLED: z.literal("true"),
  GULF_TAP_ENABLED: z.literal("true"),
  STRIPE_MODE: z.literal("test").optional(),
  TAP_SECRET_KEY: z.string().regex(/^sk_test_[A-Za-z0-9_-]+$/),
  TAP_WEBHOOK_URL: z.url({ protocol: /^https$/ }).refine(value => {
    const url = new URL(value);
    return !url.username && !url.password && !url.hash;
  }),
  TAP_CHECKOUT_HOST: z.string().max(253).regex(/^(?:[a-z0-9-]+\.)+tap\.company$/),
});

export function config() {
  const parsed = configuration.safeParse(process.env);
  check(parsed.success, "Tap sandbox is unavailable", 503);
  return parsed.data;
}

export function destination(raw?: string | null) {
  const parsed = z.url({ protocol: /^https$/ }).safeParse(raw);
  check(parsed.success, "Missing Tap checkout address", 503);
  const url = new URL(parsed.data);
  check(url.hostname === config().TAP_CHECKOUT_HOST && !url.port && !url.username && !url.password,
    "Unexpected Tap checkout address", 503);
  return url.href;
}

export async function request(path: string, payload?: object, language = "en"): Promise<unknown> {
  const key = config().TAP_SECRET_KEY;
  const response = await fetch("https://api.tap.company/v2/" + path, {
    method: payload ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + key, "Content-Type": "application/json",
      Accept: "application/json", lang_code: language,
    },
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(12_000), redirect: "error",
  }).catch(() => null);
  check(response?.ok, "Tap request requires reconciliation", 503);
  return response.json().catch(() => null);
}

export async function fetchCharge(id: string) {
  check(chargeId.safeParse(id).success, "Invalid Tap charge");
  const charge = matchedCharge(await request("charges/" + id));
  check(charge.id === id, "Tap charge mismatch", 409);
  return charge;
}

export async function fetchRefund(id: string) {
  check(refundId.safeParse(id).success, "Invalid Tap refund");
  const result = refundSchema.safeParse(await request("refunds/" + id));
  check(result.success && result.data.id === id, "Tap refund mismatch", 409);
  return result.data;
}
