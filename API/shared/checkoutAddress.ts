/** Browser and server share deterministic formatting. Never infer a missing digit. */
export type DeliveryAddress = {
  street: string;
  unit?: string | null;
  city: string;
  state: string;
  postalCode: string;
  country: string;
};

export const emptyAddress: DeliveryAddress = { street: "", city: "", state: "", postalCode: "", country: "" };
export const addressFields = ["country", "city", "state", "postalCode", "street", "unit"] as const;
export type AddressField = typeof addressFields[number];
export type AddressIssue = "required" | "format" | "postalCode" | "unit" | "long";

/** Common aliases supplement localized country names and two-letter ISO codes. */
const aliases = new Map([
  ["ksa", "SA"], ["saudi", "SA"], ["السعودية", "SA"], ["المملكة العربية السعودية", "SA"],
  ["uae", "AE"], ["الإمارات", "AE"], ["الامارات العربية المتحدة", "AE"],
  ["uk", "GB"], ["usa", "US"], ["united states of america", "US"],
]);
export const suggestedCountries = [
  "SA", "AE", "KW", "QA", "BH", "OM", "SE", "US", "GB", "CA", "FR", "ES", "PT",
  "DE", "IT", "NL", "DK", "FI", "NO", "PL", "CH", "AT", "BE", "SY", "EG", "JO", "LB", "TR",
];
for (const locale of ["en", "ar", "sv", "fr", "es", "pt"]) {
  const names = new Intl.DisplayNames(locale, { type: "region" });
  for (const code of suggestedCountries) {
    const name = names.of(code);
    if (name) aliases.set(name.toLowerCase(), code);
  }
}

export function countryCode(country: string) {
  const value = country.trim().replace(/ +/g, " ").toLowerCase();
  return aliases.get(value) ?? (/^[a-z]{2}$/.test(value) ? value.toUpperCase() : "");
}

export function latinDigits(text: string) {
  return text.replace(/[٠-٩۰-۹０-９]/g, digit => {
    const code = digit.charCodeAt(0);
    return String(code >= 0xff10 ? code - 0xff10 : code & 15);
  });
}

const numericLengths = new Map([
  ["SA", 5], ["KW", 5], ["SE", 5], ["FR", 5], ["ES", 5], ["DE", 5], ["IT", 5], ["FI", 5],
  ["DK", 4], ["NO", 4], ["BE", 4], ["CH", 4], ["AT", 4], ["OM", 3],
]);
const postalFormat = new Map([
  ["US", /^\d{5}(?:-\d{4})?$/], ["CA", /^[A-Z]\d[A-Z] \d[A-Z]\d$/],
  ["GB", /^[A-Z]{1,2}\d[A-Z\d]? \d[A-Z]{2}$|^GIR 0AA$/], ["PT", /^\d{4}-\d{3}$/],
  ["NL", /^\d{4} [A-Z]{2}$/], ["BH", /^\d{3,4}$/], ["PL", /^\d{2}-\d{3}$/],
]);

function postalCode(raw: string, code: string) {
  const text = latinDigits(raw.trim()).toUpperCase().replace(/ +/g, " ");
  const compact = text.replace(/[ -]/g, "");
  if (numericLengths.has(code) || code === "BH") return compact;
  switch (code) {
    case "US": return compact.replace(/^(\d{5})(\d{4})$/, "$1-$2");
    case "CA":
    case "GB": return compact.replace(/^(.+)(.{3})$/, "$1 $2");
    case "PT": return compact.replace(/^(\d{4})(\d{3})$/, "$1-$2");
    case "PL": return compact.replace(/^(\d{2})(\d{3})$/, "$1-$2");
    case "NL": return compact.replace(/^(\d{4})([A-Z]{2})$/, "$1 $2");
    default: return text;
  }
}

const genericPostal = /^[A-Z0-9][A-Z0-9 -]{0,11}$/;
function postalValid(value: string, code: string) {
  const length = numericLengths.get(code);
  if (length) return value.length === length && /^\d+$/.test(value);
  const pattern = postalFormat.get(code) ?? genericPostal;
  return pattern.test(value);
}

export function postalDigits(country: string) {
  return numericLengths.get(countryCode(country));
}

/** Letter substitutions can change an address, so require explicit customer approval. */
export function suggestPostal(value: DeliveryAddress) {
  const code = countryCode(value.country);
  if (!numericLengths.has(code) && code !== "US" && code !== "BH") return "";
  const typed = postalCode(value.postalCode, code);
  const candidate = typed.replace(/O/g, "0").replace(/[IL]/g, "1");
  return candidate !== typed && postalValid(candidate, code) ? candidate : "";
}

function clean(value: string) {
  return value.trim().replace(/ +/g, " ");
}

export function normalizeAddress(value: DeliveryAddress) {
  const country = clean(value.country);
  const unit = latinDigits(clean(value.unit ?? ""))
    .replace(/^(?:(?:apt\.?|apartment|unit|flat|lgh\.?|lägenhet|شقة|الشقة) *#? *|# *)(?=\d)/iu, "")
    .replace(/ *([-\/]) */g, "$1");
  return {
    street: clean(value.street), city: clean(value.city), state: clean(value.state),
    postalCode: postalCode(value.postalCode, countryCode(country)), country, ...(unit && { unit }),
  };
}

export function addressIssues(value: DeliveryAddress, gulf = false) {
  const address = normalizeAddress(value);
  const issues: Partial<Record<AddressField, AddressIssue>> = {};
  const code = countryCode(address.country);
  for (const field of addressFields) {
    const raw = value[field] ?? "";
    const text = address[field] ?? "";
    const max = field === "unit" ? 24 : 200;
    if (raw.length > max || text.length > max) issues[field] = "long";
    else if (/[\p{Cc}<>\u202a-\u202e\u2066-\u2069]/u.test(raw)) issues[field] = "format";
    else if (!text && field !== "unit") issues[field] = "required";
    else if (field === "postalCode" && !postalValid(text, code)) issues[field] = "postalCode";
    else if (field === "unit" && text && (!/^[\p{L}\d]+(?:[ /-][\p{L}\d]+)*$/u.test(text) ||
      (!/\d/.test(text) && text.length > 3))) issues[field] = "unit";
    else if (field !== "unit" && !/[\p{L}\p{N}]/u.test(text)) issues[field] = "format";
  }
  if (gulf && address.street.length + (address.unit ? address.unit.length + 3 : 0) > 150) issues.street = "long";
  return issues;
}

export function isValidAddress(value: DeliveryAddress) {
  return Object.keys(addressIssues(value)).length === 0;
}
