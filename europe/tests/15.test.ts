import { expect, it } from "vitest";
import { buildFirstPartyDispatch as build } from "../src/features/15.ts";
import { denied } from "../src/features/04.ts";
const data = {
  endpointHost: "metrics.example.eu",
  eventId: "evt-2",
  eventName: "AddToCart" as const,
  valueEur: 59.555,
  consent: denied,
};
it("blocks either missing advertising grant", () => {
  expect(
    build({ ...data, consent: { ...denied, adStorage: "granted" } }),
  ).toEqual([]);
  expect(
    build({ ...data, consent: { ...denied, adUserData: "granted" } }),
  ).toEqual([]);
});
it("shares the browser id and exact rounded value across destinations", () => {
  const rows = build({
    ...data,
    consent: { ...denied, adStorage: "granted", adUserData: "granted" },
  });
  expect(rows.map((r) => r.platform)).toEqual([
    "meta_capi",
    "tiktok_events_api",
  ]);
  expect(rows.map((r) => r.body.event_id)).toEqual(["evt-2", "evt-2"]);
  expect(rows[0].valueEur).toBe(59.56);
});
