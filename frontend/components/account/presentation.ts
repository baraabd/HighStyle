export const sections = ["tracking", "exchange", "subscriptions", "wallet"] as const;
export type Section = typeof sections[number];

export function sectionOf(value: unknown): Section {
  return sections.find(section => section === value) ?? "tracking";
}

export function accountPath(section: Section, orderId?: string) {
  const search = new URLSearchParams({ section });
  if (orderId) search.set("order", orderId);
  return "/page/account/orders?" + search;
}

export function localTime(iso: string, locale: string) {
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat(locale, {
    dateStyle: "medium", timeStyle: "short",
  }).format(date) : "—";
}

export function localRange(slot: { start: string; end: string }, locale: string) {
  const format = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  return format.formatRange(new Date(slot.start), new Date(slot.end));
}


export function variant(item: { size: string | null; color: string | null }) {
  return [item.size, item.color].filter(Boolean).join(" · ");
}

export function changedVariant(item: { size: string | null; color: string | null }, size: string, color: string) {
  return (item.size ?? "") !== size || (item.color ?? "") !== color;
}

export function warrantyState(expires: string | null, months: number | null, now: number) {
  if (!expires) return months ? "pendingWarranty" : "noWarranty";
  return Date.parse(expires) > now ? "coveredUntil" : "expiredOn";
}
