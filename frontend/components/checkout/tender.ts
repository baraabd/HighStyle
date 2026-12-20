import { currencies } from "../../../API/shared/catalogMoney.ts";
import { countryCode, latinDigits } from "../../../API/shared/checkoutAddress.ts";

export type Rate = { currency: string; perUsd: number; asOf: string };
const destinationCurrencies: Readonly<Record<string, string>> = {
  ...currencies, SE: "SEK", FR: "EUR", ES: "EUR", PT: "EUR", IT: "EUR", DE: "EUR", BE: "EUR",
  FI: "EUR", AT: "EUR", NL: "EUR", GB: "GBP", CA: "CAD", DK: "DKK", NO: "NOK", PL: "PLN",
  CH: "CHF", EG: "EGP", JO: "JOD", TR: "TRY", LB: "LBP", SY: "SYP", US: "USD",
};

export function destinationCurrency(country: string, locale: string) {
  const defaults: Record<string, string> = { sv: "SE", fr: "FR", es: "ES", pt: "PT" };
  const code = country.trim() ? countryCode(country) : defaults[locale];
  return destinationCurrencies[code] ?? "USD";
}

export function maximumCredit(totalMinor: number, balanceMinor: number) {
  if (!Number.isSafeInteger(totalMinor) || !Number.isSafeInteger(balanceMinor)) return 0;
  return Math.max(0, Math.min(totalMinor - 50, balanceMinor));
}

// Parse the entered decimal into cents without rounding money or accepting exponents.
export function creditInCents(raw: string, limit: number) {
  if (!raw) return 0;
  const match = /^(\d{1,8})(?:[.,٫](\d{0,2}))?$/.exec(latinDigits(raw.trim()));
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return cents <= limit ? cents : null;
}
