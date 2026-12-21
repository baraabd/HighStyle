export const sections = ["tracking", "exchange", "subscriptions", "wallet"] as const;
const sandboxSections = ["tracking", "returns"] as const;
export type Section = typeof sections[number] | typeof sandboxSections[number];

export function sectionsFor(sandbox: boolean): readonly Section[] {
  return sandbox ? sandboxSections : sections;
}

export function sectionOf(value: unknown, sandbox = false): Section {
  return sectionsFor(sandbox).find(section => section === value) ?? "tracking";
}

export function accountPath(section: Section, orderId?: string) {
  const search = new URLSearchParams({ section });
  if (orderId) search.set("order", orderId);
  return "/page/account/orders?" + search;
}

// Native select options only support text, so isolate each mixed-direction field.
function ltr(value: string) {
  return `\u2066${value}\u2069`;
}

export function orderOption(id: string, date: string, status: string) {
  return `${ltr("#" + id.slice(-8))} · \u2068${date}\u2069 · ${status}`;
}

export function localTime(iso: string, locale: string) {
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat(locale, {
    dateStyle: "medium", timeStyle: "short",
  }).format(date) : "—";
}

export function localRange(slot: { start: string; end: string }, locale: string) {
  const start = new Date(slot.start);
  const end = new Date(slot.end);
  if (!locale.startsWith("ar")) {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).formatRange(start, end);
  }
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const time = new Intl.DateTimeFormat(locale, {
    hour: "2-digit", minute: "2-digit", hourCycle: "h23", numberingSystem: "latn",
  });
  const endDay = day.format(start) === day.format(end) ? "" : day.format(end) + " ";
  return `${day.format(start)} من ${ltr(time.format(start))} إلى ${endDay}${ltr(time.format(end))}`;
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
