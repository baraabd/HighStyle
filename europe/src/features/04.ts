import { createHash } from "node:crypto";
import { z } from "zod";
import { code, type Feature } from "../core.ts";
const permission = z.enum(["denied", "granted"]);
export const consent = z.object({
  adStorage: permission,
  analyticsStorage: permission,
  adUserData: permission,
  adPersonalization: permission,
  marketingConsent: z.boolean(),
});
export type ConsentState = z.infer<typeof consent>;
export const denied: ConsentState = {
  adStorage: "denied",
  analyticsStorage: "denied",
  adUserData: "denied",
  adPersonalization: "denied",
  marketingConsent: false,
};
export const conversion = z.object({
  eventId: code,
  eventName: z.enum([
    "ViewContent",
    "AddToCart",
    "InitiateCheckout",
    "Purchase",
  ]),
  valueEur: z.number().min(0).max(10000000),
  consent,
  customerEmail: z.email().optional(),
  phone: z
    .string()
    .regex(/^\+[1-9]\d{6,14}$/)
    .optional(),
});
export function hashPiiForAds(value: string) {
  return createHash("sha256").update(value.trim().toLowerCase()).digest("hex");
}
export function buildServerConversionPayload(
  raw: z.infer<typeof conversion>,
  time = Date.now(),
) {
  const { consent, eventName, eventId, valueEur, customerEmail, phone } =
    conversion.parse(raw);
  if (consent.adStorage !== "granted" || consent.adUserData !== "granted")
    return null;
  return {
    eventName,
    eventId,
    eventTimeUnix: Math.floor(time / 1000),
    valueEur: Math.round(valueEur * 100) / 100,
    currency: "EUR",
    hashedEmail: customerEmail ? hashPiiForAds(customerEmail) : undefined,
    hashedPhone: phone ? hashPiiForAds(phone.slice(1)) : undefined,
    personalized: consent.adPersonalization === "granted",
  };
}
export default {
  title: "Privacy choices",
  description:
    "Choose each purpose separately. This local preview sends no tracking requests.",
  example: denied,
  async run(input) {
    const c = consent.parse(input);
    return {
      analytics_storage: c.analyticsStorage,
      ad_storage: c.adStorage,
      ad_user_data: c.adUserData,
      ad_personalization: c.adPersonalization,
      email: c.marketingConsent,
    };
  },
} satisfies Feature;
