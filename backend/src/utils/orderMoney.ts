const formatters = new Map<string, Intl.NumberFormat>();
type OrderTotal = { finalTotal: number; currency?: string | null };

export function orderMoney(order: OrderTotal | null | undefined, locale = "en") {
  if (!order || !Number.isFinite(order.finalTotal)) return "—";
  const code = order.currency?.toUpperCase() || "USD";
  if (!/^[A-Z]{3}$/.test(code)) return "—";
  const key = locale + "/" + code;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, { style: "currency", currency: code, currencyDisplay: "code" });
    if (formatters.size >= 64) formatters.clear();
    formatters.set(key, formatter);
  }
  return formatter.format(order.finalTotal);
}

export function orderDate(value: string) {
  const date = new Date(/^\d+$/.test(value) ? Number(value) : value);
  if (!Number.isFinite(date.getTime())) return "—";
  return [date.getDate(), date.getMonth() + 1, date.getFullYear()]
    .map(part => String(part).padStart(2, "0")).join("-");
}
