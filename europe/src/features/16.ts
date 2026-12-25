import { z } from "zod";
import { type Feature, RuleError } from "../core.ts";
import { market } from "./02.ts";
const euro = z.number().min(0).max(10000000).multipleOf(0.01);
const metrics = z.object({
  grossOrdersEur: euro,
  vatCollectedEur: euro,
  cogsAndShippingEur: euro,
  paymentFeesEur: euro,
  totalAdSpendEur: euro,
});
export type DailyChannelMetrics = z.infer<typeof metrics>;
const cents = (amount: number) => Math.round(amount * 100);
function report(rows: DailyChannelMetrics[], minMarginPercent: number) {
  const total = (key: keyof DailyChannelMetrics) =>
    rows.reduce((sum, row) => sum + cents(row[key]), 0);
  const gross = total("grossOrdersEur"),
    spend = total("totalAdSpendEur");
  const net = gross - total("vatCollectedEur");
  const margin =
    net - total("cogsAndShippingEur") - total("paymentFeesEur") - spend;
  return {
    blendedRoas: spend ? Math.round((gross / spend) * 100) / 100 : 0,
    contributionMarginEur: margin / 100,
    contributionMarginPercent:
      net > 0 ? Math.round((margin / net) * 10000) / 100 : 0,
    alertLowMargin: net <= 0 || margin * 100 < minMarginPercent * net,
  };
}
export function computeBlendedProfitReport(
  input: DailyChannelMetrics,
  minMarginPercent = 18,
) {
  return report([metrics.parse(input)], minMarginPercent);
}
const row = metrics.extend({ market, date: z.iso.date() });
export default {
  title: "Blended performance",
  description:
    "Use one row per market and UTC date. Revenue and VAT should already reflect returns. The total divides period revenue by period spend.",
  example: {
    start: "2026-12-01",
    end: "2026-12-31",
    markets: ["DE"],
    target: 18,
    rows: [
      {
        date: "2026-12-01",
        market: "DE",
        grossOrdersEur: 1000,
        vatCollectedEur: 200,
        cogsAndShippingEur: 250,
        paymentFeesEur: 30,
        totalAdSpendEur: 200,
      },
    ],
  },
  async run(input) {
    const q = z
      .object({
        start: z.iso.date(),
        end: z.iso.date(),
        markets: z.array(market),
        target: z.number().min(0).max(100),
        rows: z.array(row).max(5000),
      })
      .parse(input);
    const rows = q.rows
      .filter(
        (r) =>
          r.date >= q.start && r.date <= q.end && q.markets.includes(r.market),
      )
      .sort((a, b) => a.date.localeCompare(b.date));
    if (new Set(rows.map((r) => r.date + r.market)).size !== rows.length)
      throw new RuleError("Duplicate market and date");
    return rows.length
      ? [
          { period: "Total", ...report(rows, q.target) },
          ...rows.map((r) => ({
            period: r.date,
            market: r.market,
            ...report([r], q.target),
          })),
        ]
      : [];
  },
} satisfies Feature;
