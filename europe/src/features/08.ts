import { z } from "zod";
import { cents, code, RuleError, type Feature } from "../core.ts";
const limits = z.object({
  landedCostCents: cents,
  minMarginRatio: z.number().min(0).lt(1).multipleOf(0.0001),
  competitorPriceCents: cents,
  maxPriceCents: cents,
});
export function computeDynamicPriceCents(raw: z.infer<typeof limits>) {
  const p = limits.parse(raw);
  const floor = Math.ceil(
    (p.landedCostCents * 10000) /
      (10000 - Math.round(p.minMarginRatio * 10000)),
  );
  if (floor > p.maxPriceCents) throw new RuleError("Cap below margin floor");
  return Math.min(
    p.maxPriceCents,
    Math.max(floor, p.competitorPriceCents - 100),
  );
}
const batch = z
  .array(
    limits.extend({
      sku: code,
      approve: z.boolean(),
      expectedCents: cents.nullable(),
    }),
  )
  .max(500);
export default {
  title: "Price approval",
  description:
    "VAT-exclusive EUR cents. Preview first. For approval supply the last price or null for a new SKU.",
  example: [
    {
      sku: "R1",
      landedCostCents: 3000,
      minMarginRatio: 0.25,
      competitorPriceCents: 4600,
      maxPriceCents: 5000,
      expectedCents: null,
      approve: false,
    },
  ],
  async run(input, db) {
    const rules = batch.parse(input);
    return db.transaction(async (tx) => {
      const result = [];
      for (const rule of rules) {
        const proposed = computeDynamicPriceCents(rule);
        const old =
          (
            await tx.query<{ price: number }>(
              "SELECT price FROM prices WHERE sku=$1 FOR UPDATE",
              [rule.sku],
            )
          ).rows[0]?.price ?? null;
        if (rule.approve) {
          if (old !== rule.expectedCents)
            throw new RuleError("Price changed. Preview again.");
          await tx.query(
            "INSERT INTO prices(sku,price) VALUES($1,$2) ON CONFLICT(sku) DO UPDATE SET price=excluded.price,updated=now()",
            [rule.sku, proposed],
          );
        }
        result.push({
          sku: rule.sku,
          old,
          proposed,
          change: old === null ? null : proposed - old,
          approved: rule.approve,
        });
      }
      return result;
    });
  },
} satisfies Feature;
