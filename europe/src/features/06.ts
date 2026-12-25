import { randomBytes, createHash } from "node:crypto";
import { z } from "zod";
import { code, https, RuleError, type Feature, type Tx } from "../core.ts";
const engraving = z.object({
  text: z
    .string()
    .normalize()
    .trim()
    .min(1)
    .regex(/^[\p{L}\p{M}\p{N} .&’'-]+$/u),
  fontStyle: z.enum(["serif", "script", "minimal"]),
  position: z.enum(["inner", "outer"]),
});
export function validateEngravingText(raw: unknown) {
  const config = engraving.parse(raw);
  const length = Array.from(new Intl.Segmenter().segment(config.text)).length;
  if (length > (config.position === "inner" ? 18 : 24))
    throw new RuleError("Engraving too long");
  return { ...config, length };
}
const token = () => randomBytes(32).toString("base64url");
const digest = (key: string) => createHash("sha256").update(key).digest("hex");
export async function issueProfile(tx: Tx) {
  const publicSlug = token(),
    ownerKey = token();
  await tx.query("INSERT INTO nfc_profiles(slug,owner_hash) VALUES ($1,$2)", [
    publicSlug,
    digest(ownerKey),
  ]);
  return { publicSlug, ownerKey };
}
const field = z.string().regex(/^[a-zA-Z0-9_-]{43}$/);
const update = z.object({
  publicSlug: field,
  ownerKey: field,
  lock: z.boolean(),
  gift: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("message"),
      value: z
        .string()
        .trim()
        .min(1)
        .max(500)
        .regex(/^[^<>]+$/),
    }),
    z.object({ kind: z.literal("link"), value: https }),
  ]),
});
export async function updateNfcDestination(tx: Tx, raw: unknown) {
  const data = update.parse(raw);
  const result = await tx.query(
    "UPDATE nfc_profiles SET content=$1,locked=$2 WHERE slug=$3 AND owner_hash=$4 AND NOT locked RETURNING slug,locked",
    [
      JSON.stringify(data.gift),
      data.lock,
      data.publicSlug,
      digest(data.ownerKey),
    ],
  );
  if (!result.rows.length) throw new RuleError("Profile unavailable or locked");
  return result.rows[0];
}
export default {
  title: "Engraving & NFC",
  description:
    "Inner band 18 characters · outer 24. EU ring size is inner circumference in mm. Keep the edit key private. Locking is permanent.",
  example: {
    action: "preview",
    text: "Always",
    fontStyle: "serif",
    position: "inner",
    diameterMm: 17,
  },
  async run(input, db) {
    const { action } = z
      .object({ action: z.enum(["preview", "issue", "update", "read"]) })
      .parse(input);
    if (action === "issue") {
      const { orderId, sku, unit } = z
        .object({ orderId: code, sku: code, unit: z.int().min(1).max(1000) })
        .parse(input);
      return db.transaction(async (tx) => {
        const order = await tx.query(
          `SELECT id FROM checkout_orders o WHERE id=$1 AND paid AND
 (SELECT sum((item->>'quantity')::int) FROM jsonb_array_elements(o.lines) item WHERE item->>'sku'=$2)>=$3 FOR UPDATE`,
          [orderId, sku, unit],
        );
        if (!order.rows.length)
          throw new RuleError("A paid order and matching piece are required");
        const profile = await issueProfile(tx);
        const linked = await tx.query(
          "INSERT INTO issued_gifts VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING slug",
          [orderId, sku, unit, profile.publicSlug],
        );
        if (!linked.rows.length)
          throw new RuleError("Already issued for this piece");
        return profile;
      });
    }
    if (action === "update") return updateNfcDestination(db, input);
    if (action === "read") {
      const { publicSlug } = z.object({ publicSlug: field }).parse(input);
      return (
        await db.query(
          "SELECT content FROM nfc_profiles WHERE slug=$1 AND content<>''",
          [publicSlug],
        )
      ).rows;
    }
    const { diameterMm } = z
      .object({ diameterMm: z.number().min(12).max(26) })
      .parse(input);
    return {
      ...validateEngravingText(input),
      euSize: Math.round(diameterMm * Math.PI),
    };
  },
} satisfies Feature;
