import { discountedMinor, scaleFor, currencies as gulfCurrencies } from "../../../API/shared/catalogMoney.ts";
import type { ProductKind } from "../../GraphQL/Queries/productQueries";
export type { Product, ProductKind } from "../../GraphQL/Queries/productQueries";

export const supportedLocales = ["en", "ar", "sv", "es", "fr", "pt"] as const;
export type Locale = typeof supportedLocales[number];

export function isLocale(value: unknown): value is Locale {
  return supportedLocales.some(locale => locale === value);
}

export function localeOf(value: unknown): Locale {
  return isLocale(value) ? value : "en";
}

type DocumentRoute = { query?: { lng?: unknown }; asPath?: string; req?: { url?: string } };

export function documentLocale(ctx: DocumentRoute = {}): Locale {
  if (isLocale(ctx.query?.lng)) return ctx.query.lng;
  for (const path of [ctx.asPath, ctx.req?.url]) {
    if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) continue;
    const first = path.split(/[/?#]/)[1];
    if (isLocale(first)) return first;
  }
  return "en";
}

export function localizedPath(path: string = "/", locale: unknown = "en") {
  const language = localeOf(locale);
  if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return `/${language}`;
  const first = path.split(/[/?#]/)[1];
  return isLocale(first) ? path : `/${language}${path === "/" ? "" : path}`;
}

export function safeReturnPath(value: unknown, locale: string = "en") {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || /[\\\r\n]/.test(value)) return localizedPath("/", locale);
  try {
    const url = new URL(value, "https://highstyle.invalid");
    if (url.origin !== "https://highstyle.invalid") return localizedPath("/", locale);
    return localizedPath(url.pathname + url.search + url.hash, locale);
  } catch (_) {
    return localizedPath("/", locale);
  }
}

export function secureLink(value: unknown, accept?: (url: URL) => boolean): string | null {
  if (typeof value !== "string" || !/^https:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || (accept && !accept(url))) return null;
    return url.href;
  } catch { return null; }
}

export function checkoutDestination(value: unknown) {
  return secureLink(value, url =>
    url.hostname === "checkout.stripe.com" && !url.port && /^\/(?:c\/)?pay\//.test(url.pathname));
}

export function discountedAmount(product: { price: number | string; discount?: number | null }) {
  const minor = discountedMinor(product.price, product.discount ?? 0);
  return minor === null ? null : minor / 100;
}

// A catalog page can render dozens of amounts in the same locale.
// Bound the cache even when a server returns arbitrary currency codes.
const currencies = new Map<string, Intl.NumberFormat>();
function moneyFormatter(locale: Locale, currency: string) {
  const key = locale + ":" + currency;
  const existing = currencies.get(key);
  if (existing) return existing;
  const formatter = new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "code" });
  if (currencies.size >= 64) currencies.clear();
  currencies.set(key, formatter);
  return formatter;
}

const supportedCodes = new Set<string>(["USD", ...Object.values(gulfCurrencies)]);

export function currencyScale(currency: string): number {
  if (supportedCodes.has(currency.toUpperCase())) return scaleFor(currency);
  if (!/^[a-z]{3}$/i.test(currency)) return NaN;
  return 10 ** (moneyFormatter("en", currency).resolvedOptions().maximumFractionDigits ?? 2);
}

export function formatMoney(amount: number | null | undefined, locale = "en", currency = "USD") {
  if (typeof amount !== "number" || !Number.isFinite(amount) || !/^[a-z]{3}$/i.test(currency)) return "—";
  return moneyFormatter(localeOf(locale), currency).format(amount);
}

// Uploaded media uses the same-origin API rewrite; legacy public URLs cannot redirect it.
const missingImage = "/assets/images/icon-empty-cart.png";
export function imageSource(path: unknown, origin = "") {
  if (typeof path !== "string" || !path.trim()) return missingImage;
  if (!path.startsWith("/")) return secureLink(path) ?? missingImage;
  if (/\\|\.\.|%2e|%2f|%5c/i.test(path)) return missingImage;
  if (path.startsWith("/assets/")) return path;
  if (!path.startsWith("/uploads/")) return missingImage;
  return `${origin.replace(/\/$/, "")}${path}`;
}

type Stock = { status: string; __typename?: string; availableQuantity?: number; stockQuantity?: number };
export function availableUnits(product: Stock, kind: ProductKind = "physical") {
  if (product?.status !== "Available") return 0;
  if (kind === "digital" || product?.__typename === "DigitalProduct") return 99;
  const quantity = product.availableQuantity ?? 0;
  return Number.isSafeInteger(quantity) ? Math.min(99, Math.max(0, quantity)) : 0;
}

export function merchantPortalHref(locale: string) {
  const configured = process.env.NEXT_PUBLIC_MERCHANT_ORIGIN || (process.env.NODE_ENV === "development" ? "http://localhost:3001" : "");
  if (!configured) return null;
  try {
    const target = new URL(configured);
    const local = target.protocol === "http:" && ["localhost", "127.0.0.1"].includes(target.hostname) && target.port === "3001";
    if (target.origin !== configured || target.username || target.password || (target.protocol !== "https:" && !local)) return null;
    return new URL("/" + localeOf(locale) + "/merchant", target.origin).href;
  } catch (_) { return null; }
}
