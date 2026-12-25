import { it, expect } from "vitest";
import route, { selectOptimalSupplier as pick } from "../src/features/02.ts";
it("prefers local stock and rejects invalid quantities", () => {
  const a = route.example.offers[0],
    b = { ...a, supplierCode: "Other", euCountryCode: "DE", unitCostCents: 1 };
  expect(pick([b, a], 2, "se")?.totalCostCents).toBe(2200);
  expect(pick([a], 4, "SE")).toBeNull();
  expect(() => pick([a], 0, "SE")).toThrow();
});
