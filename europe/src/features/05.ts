import { z } from "zod";
import { cents, type Feature } from "../core.ts";
export const economics = z
  .object({
    grossRevenueCents: cents,
    refundsCents: cents,
    vatRatePercent: z.number().min(0).max(100).multipleOf(0.01),
    supplierCostCents: cents,
    shippingCostCents: cents,
    paymentFeeCents: cents,
    attributedAdSpendCents: cents,
  })
  .refine((v) => v.refundsCents <= v.grossRevenueCents, "Refund exceeds gross");
export type OrderUnitEconomicsInput = z.infer<typeof economics>;
export function calculateOrderUnitEconomics(raw: OrderUnitEconomicsInput) {
  const v = economics.parse(raw);
  const gross = v.grossRevenueCents - v.refundsCents;
  const divisor = 10000 + Math.round(v.vatRatePercent * 100);
  const netRevenueExVatCents = Math.floor(
    (gross * 10000 + Math.floor(divisor / 2)) / divisor,
  );
  return {
    netRevenueExVatCents,
    vatAmountCents: gross - netRevenueExVatCents,
    netProfitCents:
      netRevenueExVatCents -
      v.supplierCostCents -
      v.shippingCostCents -
      v.paymentFeeCents -
      v.attributedAdSpendCents,
    merRatio: v.attributedAdSpendCents
      ? Math.round((gross * 100) / v.attributedAdSpendCents) / 100
      : null,
  };
}
export default {
  title: "Order contribution",
  description:
    "One VAT rate per order. Refunds include VAT. Enter costs net of supplier credits. Amounts in EUR cents.",
  example: {
    grossRevenueCents: 12500,
    refundsCents: 2500,
    vatRatePercent: 25,
    supplierCostCents: 2500,
    shippingCostCents: 500,
    paymentFeeCents: 300,
    attributedAdSpendCents: 1000,
  },
  async run(input) {
    return calculateOrderUnitEconomics(economics.parse(input));
  },
} satisfies Feature;
