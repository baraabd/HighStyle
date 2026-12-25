import { it, expect } from "vitest";
import {
  auditCompetitorStack as audit,
  isTrendLaunchReady as ready,
} from "../src/features/12.ts";
it("recognizes supplied provider signals", () => {
  expect(
    audit("example.org", { "x-served-by": "stape-edge-eu" }, [
      "https://js.stripe.com/v3",
      "https://x.klarnacdn.net/kp.js",
      "posthog-js",
    ]),
  ).toMatchObject({
    hasStripe: true,
    hasKlarna: true,
    hasServerSideTracking: true,
    detectedAnalytics: ["posthog"],
  });
});
it("requires both seasonal thresholds", () => {
  expect(audit("example.org", {}, [])).toMatchObject({
    detectedAnalytics: [],
    hasServerSideTracking: false,
  });
  expect(
    ready({ keyword: "ring", searchMomentumIndex: 54, activeEuAdCount: 25 }),
  ).toBe(false);
  expect(
    ready({ keyword: "ring", searchMomentumIndex: 55, activeEuAdCount: 10 }),
  ).toBe(true);
});
