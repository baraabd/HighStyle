import { it, expect } from "vitest";
import search, { rankCatalogCandidates } from "../src/features/07.ts";
it("scores without mutating incoming search hits and hides unavailable stock", async () => {
  const item = search.example.hits[0],
    hits = [{ ...item, inStockEu: false, sku: "S" }, item];
  expect(rankCatalogCandidates(hits, search.example)[0]).toEqual(item);
  expect(hits[0].sku).toBe("S");
  expect(await search.run({ ...search.example, hits })).toEqual([item]);
});
