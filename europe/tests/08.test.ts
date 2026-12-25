import { it, expect } from "vitest";
import pricing, {
  computeDynamicPriceCents as price,
} from "../src/features/08.ts";
it("rounds up and rejects impossible floors", () => {
  const p = {
    ...pricing.example[0],
    landedCostCents: 3001,
    competitorPriceCents: 1,
  };
  expect(price(p)).toBe(4002);
  expect(() => price({ ...p, maxPriceCents: 4001 })).toThrow();
  expect(() => price({ ...p, minMarginRatio: 1 })).toThrow();
});
