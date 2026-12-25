import { z } from "zod";
import { code, country, type Feature } from "../core.ts";
import type { AdIntelligenceRecord } from "./01.ts";
const signal = z.object({
  adId: code,
  source: z.enum(["minea", "pipiads", "kalodata", "adspo", "foreplay"]),
  marketCode: country,
  lifespanDays: z.int().nonnegative(),
  hookRetentionRatio: z.number(),
  estimatedSpendEur: z.number().nonnegative(),
  hookText: z.string().optional(),
  transcript: z.string().optional(),
});
export type AdSignal = z.infer<typeof signal>;
const markets = ["SE", "DE", "NL", "FR"];
export function scoreAdSignals(signals: AdSignal[]) {
  return signals
    .map((s) => signal.parse(s))
    .filter((s) => markets.includes(s.marketCode))
    .map((s) => {
      const raw =
        Math.min(s.lifespanDays, 45) * 0.01 +
        Math.min(1, Math.max(0, s.hookRetentionRatio)) * 0.35 +
        Math.min(s.estimatedSpendEur, 10000) * 0.00002;
      const scalingConfidenceScore =
        Math.round((raw + Number.EPSILON) * 1000) / 1000;
      return {
        ...s,
        scalingConfidenceScore,
        isWinnerCandidate:
          s.lifespanDays >= 14 && scalingConfidenceScore >= 0.6,
      };
    })
    .sort(
      (a, b) =>
        b.scalingConfidenceScore - a.scalingConfidenceScore ||
        a.adId.localeCompare(b.adId),
    );
}
export default {
  title: "Ad radar",
  description:
    "Rank the latest archived signals for SE, DE, NL and FR. Records without retention are excluded.",
  example: { markets, keyword: "" },
  async run(input, db) {
    const request = z
      .object({ markets: z.array(country), keyword: z.string() })
      .parse(input);
    const result = await db.query<{ record: AdIntelligenceRecord }>(
      "SELECT DISTINCT ON (source,external_id) record FROM ads ORDER BY source,external_id,captured_at DESC",
    );
    return scoreAdSignals(
      result.rows.flatMap(({ record: r }) => {
        if (
          r.hookRetentionRatio === undefined ||
          !request.markets.includes(r.euMarketCode) ||
          ![r.hookText, r.transcript]
            .join(" ")
            .toLowerCase()
            .includes(request.keyword.toLowerCase())
        )
          return [];
        return [
          {
            adId: r.externalId,
            source: r.source,
            marketCode: r.euMarketCode,
            lifespanDays: r.adLifespanDays,
            hookRetentionRatio: r.hookRetentionRatio,
            estimatedSpendEur: r.estimatedSpendEur,
            hookText: r.hookText,
            transcript: r.transcript,
          },
        ];
      }),
    ).slice(0, 100);
  },
} satisfies Feature;
