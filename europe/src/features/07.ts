import { z } from "zod";
import { code, type Feature } from "../core.ts";
const score = z.number().min(0).max(1);
const candidate = z.object({
  sku: code,
  title: z.string(),
  category: code,
  inStockEu: z.boolean(),
  textRelevanceScore: score,
  marginWeight: score,
  material: z.string().optional(),
  size: z.string().optional(),
});
export type CatalogCandidate = z.infer<typeof candidate>;
const context = z.object({ preferredCategories: z.record(code, score) });
export function rankCatalogCandidates(
  candidates: CatalogCandidate[],
  preferences: z.infer<typeof context>,
) {
  const weights = new Map(
    Object.entries(context.parse(preferences).preferredCategories),
  );
  // Compute once per hit, then sort in O(n log n).
  return z
    .array(candidate)
    .parse(candidates)
    .map((hit) => ({
      hit,
      score:
        hit.textRelevanceScore * 0.5 +
        (weights.get(hit.category) ?? 0) * 0.3 +
        hit.marginWeight * 0.15 +
        (hit.inStockEu ? 0.05 : -0.5),
    }))
    .sort((a, b) => b.score - a.score || a.hit.sku.localeCompare(b.hit.sku))
    .map((entry) => entry.hit);
}
const query = context.extend({
  hits: z.array(candidate),
  text: z.string(),
  material: z.string(),
  size: z.string(),
});
export default {
  title: "Catalog ranking",
  description:
    "Rank normalized search hits. Narrow results by title, size or material.",
  example: {
    text: "",
    size: "",
    material: "",
    preferredCategories: { ring: 1 },
    hits: [
      {
        sku: "R1",
        title: "NFC ring",
        category: "ring",
        material: "925",
        size: "54",
        inStockEu: true,
        textRelevanceScore: 1,
        marginWeight: 0.3,
      },
    ],
  },
  async run(input) {
    const q = query.parse(input);
    return rankCatalogCandidates(
      q.hits.filter(
        (h) =>
          h.inStockEu &&
          (!q.size || h.size === q.size) &&
          (!q.material || h.material === q.material) &&
          h.title.toLowerCase().includes(q.text.toLowerCase()),
      ),
      q,
    );
  },
} satisfies Feature;
