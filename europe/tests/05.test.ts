import { it, expect } from "vitest";
import order, {
  calculateOrderUnitEconomics as calc,
} from "../src/features/05.ts";
it("reverses VAT on refunds and retains nonrefundable costs", () => {
  expect(calc(order.example)).toMatchObject({
    vatAmountCents: 2000,
    netProfitCents: 3700,
    merRatio: 10,
  });
  expect(
    calc({ ...order.example, refundsCents: 12500, attributedAdSpendCents: 0 }),
  ).toMatchObject({ vatAmountCents: 0, merRatio: null, netProfitCents: -3300 });
  expect(() => calc({ ...order.example, refundsCents: 12501 })).toThrow();
});
