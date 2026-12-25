import { z } from "zod";
import { code, type Feature } from "../core.ts";
const event = z.object({
  eventName: code,
  occurredAtIso: z.iso.datetime(),
  properties: z.record(
    code,
    z.union([z.number(), z.string().max(512), z.boolean()]),
  ),
});
export type WarehouseEvent = z.infer<typeof event>;
export function chunkWarehouseEvents(events: WarehouseEvent[], batchSize = 50) {
  const size = z.int().min(1).max(500).parse(batchSize);
  const batches: WarehouseEvent[][] = [];
  for (let i = 0; i < events.length; i += size)
    batches.push(events.slice(i, i + size));
  return batches;
}
export function buildCatalogEdgeHeaders() {
  return {
    "Cache-Control":
      "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  };
}
export default {
  title: "Readiness",
  description:
    "Live database and queue checks. Paste anonymous events to measure batch sizes. Missing field metrics remain unreported.",
  example: { batchSize: 50, events: [] },
  async run(input, db) {
    const { batchSize, events } = z
      .object({ batchSize: z.int(), events: z.array(event) })
      .parse(input);
    const start = performance.now();
    const { rows } = await db.query(
      "SELECT status,count(*)::integer AS total FROM jobs GROUP BY status",
    );
    return {
      databaseMs: Math.round(performance.now() - start),
      queue: rows,
      batches: chunkWarehouseEvents(events, batchSize).map(
        (group) => group.length,
      ),
      stripeSignatureConfigured: !!process.env.EU_STRIPE_WEBHOOK_SECRET,
      shippingSignatureConfigured: !!process.env.EU_SHIPPING_SECRET,
    };
  },
} satisfies Feature;
