import { z } from "zod";
import { code, country, https, type Feature } from "../core.ts";
const ad = z.object({
  source: z.enum(["minea", "pipiads", "adspo", "foreplay", "kalodata"]),
  externalId: code,
  platform: z.enum(["meta", "tiktok", "pinterest"]),
  euMarketCode: country,
  adLifespanDays: z.int().nonnegative(),
  hookText: z.string().trim().min(1).max(280),
  creativeUrl: https,
  estimatedSpendEur: z.number().nonnegative(),
  capturedAtIso: z.iso.datetime(),
  hookRetentionRatio: z.number().min(0).max(1).optional(),
  transcript: z.string().max(8000).optional(),
});
export type AdIntelligenceRecord = z.infer<typeof ad>;
export function ingestAdIntelligenceBatch(batch: unknown[]) {
  const records: AdIntelligenceRecord[] = [];
  const errors: { row: number; fields: string[] }[] = [];
  batch.forEach((value, i) => {
    const parsed = ad.safeParse(value);
    if (parsed.success) records.push(parsed.data);
    else
      errors.push({
        row: i + 1,
        fields: parsed.error.issues.map((issue) => issue.path.join(".")),
      });
  });
  return {
    acceptedCount: records.length,
    rejectedCount: errors.length,
    records,
    errors,
  };
}
export default {
  title: "Ad archive",
  description:
    "Import a JSON array from normalized exports. An empty array opens the latest 100 captures.",
  example: [],
  async run(input, db) {
    const result = ingestAdIntelligenceBatch(
      z.array(z.unknown()).max(500).parse(input),
    );
    return db.transaction(async (tx) => {
      let inserted = 0;
      for (const record of result.records) {
        const saved = await tx.query(
          "INSERT INTO ads VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING external_id",
          [
            record.source,
            record.externalId,
            record.capturedAtIso,
            JSON.stringify(record),
          ],
        );
        inserted += saved.rows.length;
      }
      const { rows } = await tx.query<{ record: AdIntelligenceRecord }>(
        "SELECT record FROM ads ORDER BY captured_at DESC LIMIT 100",
      );
      return [
        { inserted, rejected: result.rejectedCount },
        ...result.errors,
        ...rows.map((row) => row.record),
      ];
    });
  },
} satisfies Feature;
