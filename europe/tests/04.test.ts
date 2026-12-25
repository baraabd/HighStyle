import { expect, it } from "vitest";
import {
  denied,
  buildServerConversionPayload as build,
} from "../src/features/04.ts";
it("requires both purposes and excludes raw contacts", () => {
  const event = {
    eventId: "evt",
    eventName: "Purchase" as const,
    valueEur: 59.555,
    customerEmail: "Test@example.org",
    consent: { ...denied, adStorage: "granted" as const },
  };
  expect(build(event)).toBeNull();
  const payload = build({
    ...event,
    consent: { ...event.consent, adUserData: "granted" },
  });
  expect(payload?.hashedEmail).toHaveLength(64);
  expect(JSON.stringify(payload)).not.toContain("@");
  expect(payload?.valueEur).toBe(59.56);
});
