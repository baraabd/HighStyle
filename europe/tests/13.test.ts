import { it, expect } from "vitest";
import feeds, { readFeed } from "../src/features/13.ts";
it("limits warehouses, shipping and quantities", () => {
  const item = feeds.example.feed[0];
  const rows = readFeed([
    item,
    { ...item, warehouseCountry: "CN" },
    { ...item, estimatedDispatchDays: 7, stockQty: -4 },
  ]);
  expect(rows.map((r) => r.eligibleForFastEuShipping)).toEqual([
    true,
    false,
    false,
  ]);
  expect(rows[0].warehouseCountry).toBe("ES");
  expect(rows[2].stockQty).toBe(0);
});
it("reads equivalent CSV and XML and rejects document declarations", () => {
  const item = feeds.example.feed[0];
  const csv =
    Object.keys(item).join(",") + "\n" + Object.values(item).join(",");
  const xml =
    "<feed><item>" +
    Object.entries(item)
      .map(([k, v]) => "<" + k + ">" + v + "</" + k + ">")
      .join("") +
    "</item></feed>";
  expect(readFeed(csv)).toEqual(readFeed(xml));
  expect(() => readFeed("<!DOCTYPE feed>" + xml)).toThrow();
});
