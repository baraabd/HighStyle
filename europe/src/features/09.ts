import { z } from "zod";
import { RuleError, code, type Tx, type Feature } from "../core.ts";
import { enqueue, type Job } from "../queue.ts";
const kinds = z.enum([
  "order_confirmation",
  "tracking_update",
  "abandoned_cart",
  "review_photo_request",
  "winback",
  "vip_nfc_reorder",
]);
export type NotificationKind = z.infer<typeof kinds>;
export function evaluateNotificationPolicy({
  kind,
  marketingConsent,
}: {
  kind: NotificationKind;
  marketingConsent: boolean;
}) {
  const transactional =
    kind === "order_confirmation" || kind === "tracking_update";
  const shouldSend = transactional || marketingConsent === true;
  return {
    channel: transactional ? "transactional" : "marketing",
    shouldSend,
    reason: shouldSend ? "allowed" : "missing_marketing_consent",
  };
}
const message = z.object({ kind: kinds, customer: code, reference: code });
const templates: Record<NotificationKind, string> = {
  order_confirmation: "Order confirmed",
  tracking_update: "Your shipment has an update",
  abandoned_cart: "Your selection is saved",
  review_photo_request: "Share a photo of your piece",
  winback: "Discover the latest collection",
  vip_nfc_reorder: "Choose your next NFC gift",
};
export type Message = z.infer<typeof message>;
async function preview(tx: Tx, item: Message) {
  const preference = (
    await tx.query<{ marketing: boolean }>(
      "SELECT marketing FROM preferences WHERE customer=$1",
      [item.customer],
    )
  ).rows[0];
  const policy = evaluateNotificationPolicy({
    kind: item.kind,
    marketingConsent: preference?.marketing ?? false,
  });
  return {
    ...policy,
    subject: templates[item.kind],
    text: templates[item.kind] + " · " + item.reference,
  };
}
export async function scheduleMessage(tx: Tx, item: Message, due: Date) {
  const parsed = message.parse(item);
  if (!(await preview(tx, parsed)).shouldSend) return false;
  return enqueue(
    tx,
    ["mail", parsed.kind, parsed.customer, parsed.reference].join(":"),
    "mail",
    parsed,
    due,
  );
}
export async function deliverMail(
  tx: Tx,
  job: Job,
  send: (
    id: string,
    customer: string,
    subject: string,
    text: string,
  ) => Promise<void>,
) {
  const data = message.parse(job.payload);
  const result = await preview(tx, data);
  if (result.shouldSend)
    await send(job.id, data.customer, result.subject, result.text);
}
export default {
  title: "Message studio",
  description:
    "Preview by customer reference. Only save preferences after an explicit customer choice. Queue once per kind and reference.",
  example: {
    kind: "abandoned_cart",
    customer: "demo",
    reference: "cart-1",
    action: "preview",
    marketingConsent: false,
  },
  async run(input, db) {
    const data = message
      .extend({
        action: z.enum(["preview", "savePreference", "queue"]),
        marketingConsent: z.boolean(),
      })
      .parse(input);
    if (data.action === "savePreference")
      await db.query(
        "INSERT INTO preferences VALUES($1,$2,now()) ON CONFLICT(customer) DO UPDATE SET marketing=excluded.marketing,changed_at=now()",
        [data.customer, data.marketingConsent],
      );
    if (data.action === "queue" && data.kind === "review_photo_request")
      throw new RuleError("Reviews require delivery");
    const queued =
      data.action === "queue" && (await scheduleMessage(db, data, new Date()));
    return { ...(await preview(db, data)), queued };
  },
} satisfies Feature;
