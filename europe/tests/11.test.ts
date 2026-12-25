import { it, expect } from "vitest";
import { scoreAdSignals as score, type AdSignal } from "../src/features/11.ts";
const winner: AdSignal = {
  adId: "winner",
  source: "pipiads",
  marketCode: "DE",
  lifespanDays: 45,
  hookRetentionRatio: 0.85,
  estimatedSpendEur: 12000,
};
it("rounds the weighted score of 0.9475 once and caps spend", () => {
  const ranked = score([
    {
      ...winner,
      adId: "short",
      lifespanDays: 3,
      hookRetentionRatio: 0.1,
      estimatedSpendEur: 200,
    },
    winner,
  ]);
  expect(ranked[0]).toMatchObject({
    scalingConfidenceScore: 0.948,
    isWinnerCandidate: true,
  });
  expect(ranked[1].isWinnerCandidate).toBe(false);
});
it("clamps retention and restricts markets", () => {
  expect(score([])).toEqual([]);
  expect(score([{ ...winner, marketCode: "US" }])).toEqual([]);
  expect(
    score([
      {
        ...winner,
        lifespanDays: 0,
        hookRetentionRatio: -0.5,
        estimatedSpendEur: 0,
      },
    ])[0].scalingConfidenceScore,
  ).toBe(0);
});
