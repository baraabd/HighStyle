import { it, expect } from "vitest";
import blended, {
  computeBlendedProfitReport as report,
} from "../src/features/16.ts";
it("sums cents and flags weak contribution", async () => {
  const row = blended.example.rows[0];
  expect(report(row)).toEqual({
    blendedRoas: 5,
    contributionMarginEur: 320,
    contributionMarginPercent: 40,
    alertLowMargin: false,
  });
  expect(report({ ...row, totalAdSpendEur: 0 }).blendedRoas).toBe(0);
  expect(report({ ...row, totalAdSpendEur: 500 }).alertLowMargin).toBe(true);
  await expect(
    blended.run({ ...blended.example, rows: [row, row] }),
  ).rejects.toThrow();
});
