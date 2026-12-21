// The country is a warehouse selection, never an assertion of product origin.
export const CJ_COUNTRIES = ["DE", "PL", "ES", "FR", "IT"] as const;
export type CjCountry = typeof CJ_COUNTRIES[number];
export const CJ_MARKUP_LIMIT = 20_000;
export const CJ_STAGES = ["UNPAID", "PENDING", "PROCESSING", "SHIPPED", "DELIVERED", "CLOSED"] as const;

export function safeCjPhoto(value: string | null | undefined): value is string {
  if (!value || value.length > 2048 || !URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password && !url.port &&
    (url.hostname.endsWith(".cjdropshipping.com") || url.hostname === "cc-west-usa.oss-us-west-1.aliyuncs.com") &&
    /\.(?:png|webp|jpe?g|avif)$/i.test(url.pathname);
}

export function cjRetailCents(costCents: number, markupBps: number) {
  return Math.ceil(costCents * (10_000 + markupBps) / 10_000);
}
