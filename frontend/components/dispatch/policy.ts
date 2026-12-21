import { CJ_COUNTRIES, type CjCountry } from "../../../API/shared/cjCatalog.ts";
import { cjDestinations, CJ_MAX_VARIANTS } from "../../../API/shared/cjCountries.ts";
import { countryCode } from "../../../API/shared/checkoutAddress.ts";
import type { Locale } from "../storefront/commerce.ts";

const names = new Map<Locale, Intl.DisplayNames>();

export function region(code: string, locale: Locale) {
  let formatter = names.get(locale);
  if (!formatter) {
    formatter = new Intl.DisplayNames(locale, { type: "region" });
    names.set(locale, formatter);
  }
  return formatter.of(code) ?? code;
}

export function warehouse(code: unknown) {
  return CJ_COUNTRIES.find(country => country === code);
}

export function destination(value: string) {
  const code = countryCode(value);
  return cjDestinations.find(candidate => candidate === code);
}

export function dispatchLabel(country: CjCountry, locale: Locale) {
  const prefix = locale === "ar" ? "الشحن من " : locale === "sv" ? "Skickas från " : "Ships from ";
  return prefix + region(country, locale);
}

type Line = { ProductID?: string; cjCountryCode?: string | null };
export type Dispatch =
  | { kind: "regular" }
  | { kind: "blocked"; reason: "mixed" | "limit" }
  | { kind: "sandbox"; country: CjCountry };

// A test payment cannot include live goods or more than one departure country.
// The server separately validates ownership, stock and the final quoted amount.
export function dispatchFor(lines: readonly Line[]): Dispatch {
  if (lines.every(line => line.cjCountryCode == null)) return { kind: "regular" };
  const country = warehouse(lines[0]?.cjCountryCode);
  if (!country || lines.some(line => line.cjCountryCode !== country)) return { kind: "blocked", reason: "mixed" };
  // Each imported variant and warehouse pair has its own catalogue product.
  if (new Set(lines.map(line => line.ProductID)).size > CJ_MAX_VARIANTS) return { kind: "blocked", reason: "limit" };
  return { kind: "sandbox", country };
}

export function checkoutAllowed(dispatch: Dispatch, enabled: boolean, cj: boolean, mode?: string) {
  return enabled && (dispatch.kind === "regular" || (dispatch.kind === "sandbox" && cj && mode === "test"));
}
