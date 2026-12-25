import { expect, it } from "vitest";
import { evaluateNotificationPolicy as policy } from "../src/features/09.ts";
it("allows order updates while suppressing marketing by default", () => {
  expect(
    policy({ kind: "tracking_update", marketingConsent: false }).shouldSend,
  ).toBe(true);
  expect(
    policy({ kind: "review_photo_request", marketingConsent: false })
      .shouldSend,
  ).toBe(false);
  expect(
    policy({ kind: "abandoned_cart", marketingConsent: true }).shouldSend,
  ).toBe(true);
});
