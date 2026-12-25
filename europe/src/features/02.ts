import { z } from "zod";
import {
  code,
  country,
  cents,
  RuleError,
  type Feature,
  type Tx,
} from "../core.ts";
export const eu = new Set(
  "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE".split(
    " ",
  ),
);
export const market = country.refine((v) => eu.has(v), "EU market required");
export const quantity = z.int().min(1).max(1000);
const offer = z.object({
  supplierCode: code,
  euCountryCode: market,
  stockQuantity: cents,
  unitCostCents: cents,
  shippingCostCents: cents,
  priorityRank: cents,
});
export type SupplierOffer = z.infer<typeof offer>;
export function selectOptimalSupplier(
  offers: SupplierOffer[],
  requestedQuantity: number,
  buyerCountryCode: string,
) {
  const count = quantity.parse(requestedQuantity),
    buyer = market.parse(buyerCountryCode);
  const eligible = offers
    .map((row) => offer.parse(row))
    .filter((row) => row.stockQuantity >= count)
    .map((row) => ({
      ...row,
      local: row.euCountryCode === buyer,
      total: count * row.unitCostCents + row.shippingCostCents,
    }));
  const best = eligible.sort(
    (a, b) =>
      Number(b.local) - Number(a.local) ||
      a.total - b.total ||
      a.priorityRank - b.priorityRank ||
      a.supplierCode.localeCompare(b.supplierCode) ||
      a.euCountryCode.localeCompare(b.euCountryCode),
  )[0];
  return best
    ? {
        selectedSupplierCode: best.supplierCode,
        warehouse: best.euCountryCode,
        totalCostCents: best.total,
        reason: best.local ? "eu_local_optimal" : "fallback_priority",
      }
    : null;
}
export async function reserve(
  tx: Tx,
  key: string,
  sku: string,
  count: number,
  buyer: string,
) {
  const previous = await tx.query<{
    sku: string;
    count: number;
    buyer: string;
    decision: NonNullable<ReturnType<typeof selectOptimalSupplier>>;
  }>("SELECT * FROM reservations WHERE id=$1", [key]);
  const row = previous.rows[0];
  if (row) {
    if (row.sku !== sku || row.count !== count || row.buyer !== buyer)
      throw new RuleError("Reservation key conflict");
    return row.decision;
  }
  const offers = await tx.query<SupplierOffer>(
    'SELECT supplier AS "supplierCode",warehouse AS "euCountryCode",available AS "stockQuantity",unit_cost AS "unitCostCents",shipping AS "shippingCostCents",0 AS "priorityRank" FROM supplier_products WHERE approved AND sku=$1 ORDER BY supplier,warehouse FOR UPDATE',
    [sku],
  );
  const decision = selectOptimalSupplier(offers.rows, count, buyer);
  if (!decision) throw new RuleError("Insufficient eligible stock");
  await tx.query("INSERT INTO reservations VALUES ($1,$2,$3,$4,$5)", [
    key,
    sku,
    count,
    buyer,
    JSON.stringify(decision),
  ]);
  await tx.query(
    "UPDATE supplier_products SET available=available-$1 WHERE sku=$2 AND supplier=$3 AND warehouse=$4",
    [count, sku, decision.selectedSupplierCode, decision.warehouse],
  );
  return decision;
}
const example = {
  buyer: "SE",
  quantity: 2,
  offers: [
    {
      supplierCode: "Nord",
      euCountryCode: "SE",
      stockQuantity: 3,
      unitCostCents: 1000,
      shippingCostCents: 200,
      priorityRank: 1,
    },
  ],
};
export default {
  title: "Route planner",
  description:
    "Compare eligible EU stock. Local warehouse first, then total in cents and priority. Preview only.",
  example,
  async run(input) {
    const data = z
      .object({ buyer: market, quantity, offers: z.array(offer) })
      .parse(input);
    return (
      selectOptimalSupplier(data.offers, data.quantity, data.buyer) ?? {
        status: "No stock",
      }
    );
  },
} satisfies Feature;
