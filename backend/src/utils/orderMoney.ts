type OrderTotal = { finalTotal: number; currency?: string | null };

export function orderMoney(order: OrderTotal | null | undefined, locale = "en") {
  if (!order || !Number.isFinite(order.finalTotal)) return "—";
  const code = order.currency?.toUpperCase() || "USD";
  if (!/^[A-Z]{3}$/.test(code)) return "—";
  return new Intl.NumberFormat(locale, {
    style: "currency", currency: code, currencyDisplay: "code",
  }).format(order.finalTotal);
}
