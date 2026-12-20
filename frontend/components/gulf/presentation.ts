import { secureLink } from "../storefront/commerce.ts";

import { countries, currencies, scaleFor, type Country } from "../../../API/shared/catalogMoney.ts";
import type { Journey, Quote } from "./operations";
export { countries, type Country };
export type Copy = (english: string, arabic: string) => string;

export function copyFor(locale: string): Copy {
  return (english, arabic) => locale === "ar" ? arabic : english;
}

export function destination(value: unknown): Country {
  return countries.find(country => country === value) ?? "SA";
}

export function returnTime(deadline: string | null, now: number) {
  const remaining = deadline ? Date.parse(deadline) - now : 0;
  if (!Number.isFinite(remaining) || remaining <= 0) return null;
  const minutes = Math.ceil(remaining / 60_000);
  return { days: Math.floor(minutes / 1440), hours: Math.floor(minutes / 60) % 24, minutes: minutes % 60 };
}

type ReturnState = "review" | "unpaid" | "excluded" | "undelivered" | "closed" | "history" | "incomplete"
  | { deadline: string; left: NonNullable<ReturnType<typeof returnTime>>; dispatch: boolean };

export function returnState(journey: Journey, now: number): ReturnState {
  const details = journey.returnRequest;
  if (journey.paymentStatus === "DISPUTED") return "review";
  if (details && !["REQUESTED", "APPROVED"].includes(details.status)) return "history";
  if (journey.paymentStatus !== "CAPTURED") return "unpaid";
  if (!journey.returnable) return "excluded";
  const delivered = Date.parse(journey.deliveredAt ?? "");
  if (!Number.isFinite(delivered) || delivered > now) return "undelivered";
  // Neither approval nor a stale request can extend the order's dispatch deadline.
  const end = Date.parse(journey.returnDeadline ?? "");
  const expires = details ? Math.min(end, Date.parse(details.deadline)) : end;
  if (!Number.isFinite(expires)) return "closed";
  const deadline = new Date(expires).toISOString();
  const left = returnTime(deadline, now);
  if (!left) return "closed";
  const dispatch = details?.status === "APPROVED";
  if (dispatch && (!details.rma?.trim() || !details.address?.trim() ||
    details.refundMinor === null || details.refundMinor <= 0 ||
    details.deductionMinor === null || details.deductionMinor < 0 ||
    (details.deductionMinor > 0 && (!secureLink(details.labelUrl) || !details.reviewNote?.trim())))) return "incomplete";
  return { deadline, left, dispatch };
}

export function nextAttempt(previous: { fingerprint: string; key: string } | null, fingerprint: string) {
  return previous?.fingerprint === fingerprint ? previous : { fingerprint, key: crypto.randomUUID() };
}

export function tapDestination(value: unknown, configuredHost?: string) {
  if (typeof value !== "string" || !configuredHost || !/^([a-z0-9-]+\.)+tap\.company$/.test(configuredHost)) return null;
  return secureLink(value, url => url.hostname === configuredHost && !url.port);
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

export function canPay(quote: Quote, country: Country): boolean {
  if (!quote.payable || (quote.terms !== "DAP" && quote.terms !== "DDP") ||
    quote.currency !== currencies[country] || quote.scale !== scaleFor(quote.currency)) return false;
  const { standard, deferred } = paymentOptions(quote.methods);
  return standard.length + deferred.length > 0;
}

export function paymentSelection(methods: readonly string[], value: unknown): { paymentMethod?: Installment } {
  const { standard, deferred } = paymentOptions(methods);
  if ((value === null || value === "") && standard.length) return {};
  const paymentMethod = deferred.find(method => method === value);
  if (!paymentMethod) throw new Error("Choose an available payment method");
  return { paymentMethod };
}
