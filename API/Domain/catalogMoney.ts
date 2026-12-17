/** Public market metadata. Do not import gateway configuration into a browser bundle. */
export const countries = ["SA", "AE", "KW", "QA", "BH", "OM"] as const;
export type Country = typeof countries[number];
export const currencies = {
  SA: "SAR", AE: "AED", KW: "KWD", QA: "QAR", BH: "BHD", OM: "OMR",
} as const satisfies Record<Country, string>;
export const prefixes = {
  SA: "+966", AE: "+971", KW: "+965", QA: "+974", BH: "+973", OM: "+968",
} as const satisfies Record<Country, string>;

export function scaleFor(code: string) {
  switch (code.toUpperCase()) {
    case currencies.KW:
    case currencies.BH:
    case currencies.OM: return 1000;
    default: return 100;
  }
}

/** Legacy USD catalog only. Round the trusted list price before applying its percentage. */
export function discountedMinor(price: unknown, discount: unknown = 0): number | null {
  if (typeof price !== "number" || !Number.isFinite(price) || price < 0 || price > 1_000_000 ||
    typeof discount !== "number" || !Number.isFinite(discount) || discount < 0 || discount > 100) return null;
  const cents = Math.round((price + Number.EPSILON) * 100);
  return Math.round(cents * (100 - discount) / 100);
}
