export const countries = ["SA", "AE", "KW", "QA", "BH", "OM"] as const;
export type Country = typeof countries[number];
export type Copy = (english: string, arabic: string) => string;

export function copyFor(locale: string): Copy {
  return (english, arabic) => locale === "ar" ? arabic : english;
}

export function destination(value: unknown): Country {
  return countries.find(country => country === value) ?? "SA";
}

export function currencyScale(currency: string): number {
  const options = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions();
  return 10 ** (options.maximumFractionDigits ?? 2);
}

export function returnTime(deadline: string | null, now: number) {
  const remaining = deadline ? Date.parse(deadline) - now : 0;
  if (!Number.isFinite(remaining) || remaining <= 0) return null;
  const minutes = Math.ceil(remaining / 60_000);
  return { days: Math.floor(minutes / 1440), hours: Math.floor(minutes / 60) % 24, minutes: minutes % 60 };
}

export function secureLink(link?: string | null) {
  if (!link) return null;
  try {
    const url = new URL(link);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch {
    return null;
  }
  return null;
}

export function nextAttempt(previous: { fingerprint: string; key: string } | null, fingerprint: string) {
  return previous?.fingerprint === fingerprint ? previous : { fingerprint, key: crypto.randomUUID() };
}

export function tapDestination(value: unknown, configuredHost?: string) {
  if (typeof value !== "string" || !configuredHost || !/^([a-z0-9-]+\.)+tap\.company$/.test(configuredHost)) return null;
  const href = secureLink(value);
  if (!href) return null;
  const url = new URL(href);
  return url.hostname === configuredHost && !url.port ? href : null;
}

export type Installment = "TABBY" | "TAMARA";
const hosted = ["CARD", "APPLE_PAY", "MADA", "KNET", "BENEFIT", "OMANNET", "STC_PAY"];
const installments: Installment[] = ["TABBY", "TAMARA"];

export function paymentOptions(methods: readonly string[]) {
  return {
    standard: hosted.filter(method => methods.includes(method)),
    deferred: installments.filter(method => methods.includes(method)),
  };
}

export function paymentSelection(methods: readonly string[], value: unknown): { paymentMethod?: Installment } {
  const { standard, deferred } = paymentOptions(methods);
  if ((value === null || value === "") && standard.length) return {};
  const paymentMethod = deferred.find(method => method === value);
  if (!paymentMethod) throw new Error("Choose an available payment method");
  return { paymentMethod };
}
