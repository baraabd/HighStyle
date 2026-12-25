import { z } from "zod";
import { code, type Tx, type Feature, RuleError } from "../core.ts";
import { scheduleMessage } from "./09.ts";
const schedule = z.object({
  orderId: code,
  deliveredAtIso: z.iso.datetime(),
  delayDays: z.int().min(0).max(365).default(5),
});
export function schedulePostDeliveryReview(raw: z.input<typeof schedule>) {
  const { orderId, deliveredAtIso, delayDays } = schedule.parse(raw);
  return {
    orderId,
    provider: "judgeme_loox",
    templateKey: "review_photo_request",
    scheduledForIso: new Date(
      Date.parse(deliveredAtIso) + delayDays * 86400000,
    ).toISOString(),
  };
}
export async function planReview(tx: Tx, orderId: string, customer: string) {
  const row = (
    await tx.query<{ last: Date }>(
      `SELECT max(delivered_at) AS last FROM fulfillments WHERE order_id=$1 HAVING count(*)>0 AND count(delivered_at)=count(*)`,
      [orderId],
    )
  ).rows[0];
  if (!row) return false;
  const plan = schedulePostDeliveryReview({
    orderId,
    deliveredAtIso: row.last.toISOString(),
  });
  return scheduleMessage(
    tx,
    { customer, kind: "review_photo_request", reference: orderId },
    new Date(plan.scheduledForIso),
  );
}
const label = z.string().trim().min(1).max(80);
const review = z.object({
  action: z.literal("publish"),
  orderId: code,
  sku: code,
  material: label,
  size: label,
  stars: z.int().min(1).max(5),
  alt: label,
  photo: z
    .string()
    .max(300000)
    .regex(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/),
  permission: z.literal(true),
});
const gallery = z.object({
  action: z.literal("gallery"),
  material: z.string(),
  size: z.string(),
});
export default {
  title: "Verified gallery",
  description:
    "Browse approved photos by material and size. Publication requires customer permission, a purchased SKU and completed delivery.",
  example: { action: "gallery", material: "", size: "" },
  async run(input, db) {
    const data = z.discriminatedUnion("action", [gallery, review]).parse(input);
    if (data.action === "publish") {
      const result = await db.query(
        `INSERT INTO reviews(order_id,sku,material,size,stars,alt,photo)
 SELECT id,$2,$3,$4,$5,$6,$7 FROM checkout_orders o WHERE id=$1 AND paid AND lines @> jsonb_build_array(jsonb_build_object('sku',$2::text))
 AND EXISTS(SELECT 1 FROM fulfillments WHERE order_id=o.id)
 AND NOT EXISTS(SELECT 1 FROM fulfillments WHERE order_id=o.id AND delivered_at IS NULL)
 ON CONFLICT DO NOTHING RETURNING sku`,
        [
          data.orderId,
          data.sku,
          data.material,
          data.size,
          data.stars,
          data.alt,
          data.photo,
        ],
      );
      if (!result.rows.length)
        throw new RuleError("Already published or no delivered purchase found");
      return result.rows;
    }
    return (
      await db.query(
        "SELECT sku,material,size,stars,alt,photo FROM reviews WHERE ($1='' OR material=$1) AND ($2='' OR size=$2) ORDER BY published_at DESC LIMIT 20",
        [data.material, data.size],
      )
    ).rows;
  },
} satisfies Feature;
