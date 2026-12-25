import { planReview } from "./20.ts";
import { z } from "zod";
import { code, cents, RuleError, type Db, type Feature } from "../core.ts";
import { reserve, quantity } from "./02.ts";
import { scheduleMessage } from "./09.ts";
import { enqueue } from "../queue.ts";
export const line = z.object({ sku: code, quantity });
const routed = line.extend({ supplierCode: code });
export type OrderLineItem = z.infer<typeof routed>;
export function buildOrderDispatchBatches(
  orderId: string,
  items: OrderLineItem[],
) {
  code.parse(orderId);
  const groups = new Map<string, z.infer<typeof line>[]>();
  for (const { supplierCode, sku, quantity } of z.array(routed).parse(items)) {
    const group = groups.get(supplierCode) ?? [];
    group.push({ sku, quantity });
    groups.set(supplierCode, group);
  }
  return Array.from(groups, ([supplierCode, items]) => ({
    orderId,
    supplierCode,
    items,
    idempotencyKey: ["dispatch", orderId, supplierCode].join(":"),
  }));
}
const payment = z.object({
  id: code,
  amount_received: cents,
  currency: z.string().toUpperCase(),
  status: z.literal("succeeded"),
  livemode: z.literal(false),
});
export async function settle(db: Db, raw: unknown) {
  const intent = payment.parse(raw);
  return db.transaction(async (tx) => {
    const order = (
      await tx.query<{
        id: string;
        customer: string;
        amount: number;
        currency: string;
        buyer: string;
        lines: unknown;
        paid: boolean;
      }>("SELECT * FROM checkout_orders WHERE intent=$1 FOR UPDATE", [
        intent.id,
      ])
    ).rows[0];
    if (
      !order ||
      order.currency !== intent.currency ||
      order.amount !== intent.amount_received
    )
      throw new RuleError("Unmatched payment");
    if (order.paid) return;
    const lines = z.array(line).min(1).max(100).parse(order.lines);
    const routed: OrderLineItem[] = [];
    for (const [index, item] of lines.entries()) {
      const choice = await reserve(
        tx,
        order.id + ":" + index,
        item.sku,
        item.quantity,
        order.buyer,
      );
      const offer = (
        await tx.query<{ supplier_sku: string }>(
          "SELECT supplier_sku FROM supplier_products WHERE sku=$1 AND supplier=$2 AND warehouse=$3",
          [item.sku, choice.selectedSupplierCode, choice.warehouse],
        )
      ).rows[0];
      routed.push({
        sku: offer.supplier_sku,
        supplierCode: choice.selectedSupplierCode + "_" + choice.warehouse,
        quantity: item.quantity,
      });
    }
    for (const batch of buildOrderDispatchBatches(order.id, routed)) {
      await tx.query(
        "INSERT INTO fulfillments(dispatch_key,order_id,supplier,items) VALUES ($1,$2,$3,$4)",
        [
          batch.idempotencyKey,
          order.id,
          batch.supplierCode,
          JSON.stringify(batch.items),
        ],
      );
      await enqueue(tx, batch.idempotencyKey, "dispatch", batch);
    }
    await tx.query("UPDATE checkout_orders SET paid=true WHERE id=$1", [
      order.id,
    ]);
    await scheduleMessage(
      tx,
      {
        kind: "order_confirmation",
        customer: order.customer,
        reference: order.id,
      },
      new Date(),
    );
  });
}
const tracking = z.object({
  orderId: code,
  supplierCode: code,
  tracking_number: code,
  deliveredAtIso: z.iso.datetime().optional(),
});
export async function shipment(db: Db, raw: unknown) {
  const data = tracking.parse(raw);
  if (data.deliveredAtIso && Date.parse(data.deliveredAtIso) > Date.now())
    throw new RuleError("Future delivery");
  return db.transaction(async (tx) => {
    const match = await tx.query<{ customer: string }>(
      `UPDATE fulfillments f SET tracking_number=$3, delivered_at=coalesce(f.delivered_at,$4::timestamptz),status=CASE WHEN f.delivered_at IS NOT NULL OR $4::timestamptz IS NOT NULL THEN 'delivered' ELSE 'shipped' END
 FROM checkout_orders o WHERE o.id=f.order_id AND o.paid AND f.order_id=$1 AND f.supplier=$2 AND (f.tracking_number IS NULL OR f.tracking_number=$3) RETURNING o.customer`,
      [
        data.orderId,
        data.supplierCode,
        data.tracking_number,
        data.deliveredAtIso ?? null,
      ],
    );
    if (!match.rows.length)
      throw new RuleError("Unknown shipment or conflicting tracking number");
    if (data.deliveredAtIso)
      await planReview(tx, data.orderId, match.rows[0].customer);
    await scheduleMessage(
      tx,
      {
        kind: "tracking_update",
        customer: match.rows[0].customer,
        reference: data.tracking_number,
      },
      new Date(),
    );
  });
}
export default {
  title: "Fulfillments",
  description:
    "View split shipments, tracking numbers and delivery timestamps. Leave order ID empty for latest references.",
  example: { orderId: "" },
  async run(input, db) {
    const { orderId } = z
      .object({ orderId: code.or(z.literal("")) })
      .parse(input);
    return (
      await db.query(
        "SELECT * FROM fulfillments WHERE $1='' OR order_id=$1 ORDER BY order_id DESC LIMIT 100",
        [orderId],
      )
    ).rows;
  },
} satisfies Feature;
