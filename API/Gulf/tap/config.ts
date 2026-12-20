import { z } from "zod";

export const configuration = z.object({
  PAYMENTS_ENABLED: z.literal("true"),
  GULF_TAP_ENABLED: z.literal("true"),
  STRIPE_MODE: z.literal("test").optional(),
  TAP_SECRET_KEY: z.string().regex(/^sk_test_[A-Za-z0-9_-]+$/),
  TAP_WEBHOOK_URL: z.url({ protocol: /^https$/ }).refine(value => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return !url.username && !url.password && !url.hash;
  }),
  TAP_CHECKOUT_HOST: z.string().max(253).regex(/^(?:[a-z0-9-]+\.)+tap\.company$/),
});
