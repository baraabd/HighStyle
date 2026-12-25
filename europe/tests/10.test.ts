import { it, expect } from "vitest";
import { chunkWarehouseEvents as chunk } from "../src/features/10.ts";
it("preserves order and enforces the batch bound", () => {
  const rows = Array.from({ length: 101 }, (_, i) => ({
    eventName: "sale",
    occurredAtIso: new Date().toISOString(),
    properties: { i },
  }));
  expect(chunk(rows).map((b) => b.length)).toEqual([50, 50, 1]);
  expect(chunk(rows).flat()).toEqual(rows);
  expect(() => chunk(rows, 501)).toThrow();
});
