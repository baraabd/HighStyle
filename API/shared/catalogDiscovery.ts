/** The public catalog accepts optional operators in the existing bounded search field.
 * Private merchant queries and ordinary text searches retain literal matching. */
export const searchLimit = 120;

export interface Discovery {
  phrase: string;
  fit: string;
  budget: string;
  fastest: string;
}

export const emptyDiscovery: Discovery = { phrase: "", fit: "", budget: "", fastest: "" };

export function discoveryQuery(input: Discovery, physical: boolean) {
  const { phrase, fit, budget, fastest } = input;
  return [
    phrase.trim(),
    fit.trim() && (physical ? 'size:"' : 'system:"') + fit.trim() + '"',
    budget && "max:" + budget,
    physical && fastest && "fast:" + fastest,
  ].filter(Boolean).join(" ");
}

export function parseDiscovery(search: string, physical: boolean): Discovery {
  const result = { ...emptyDiscovery };
  result.phrase = search.replace(
    /(?:^|\s)(?:(size|system):"([^"\r\n]{1,40})"|max:(\d{1,7}(?:\.\d{1,2})?)|fast:([a-z]{2}))(?=\s|$)/gi,
    (token: string, field?: string, value?: string, budget?: string, region?: string) => {
      if (value && field?.toLowerCase() === (physical ? "size" : "system")) result.fit = value.trim();
      else if (budget && Number(budget) <= 1_000_000) result.budget = budget;
      else if (physical && region) result.fastest = region.toUpperCase();
      else return token;
      return "";
    },
  ).trim();
  return result;
}

// A seller publishes a whole-day upper estimate per destination. Missing data
// must stay unknown. Checkout continues to be authoritative for shipping.
const dayRange = "([1-9]|[1-8][0-9]|90)";
const sellerTag = new RegExp("^eta:([a-z]{2}):" + dayRange + "$", "i");

export function estimatePattern(region: string) {
  if (!/^[A-Z]{2}$/.test(region)) throw new RangeError("Invalid delivery region");
  return new RegExp("^eta:" + region + ":" + dayRange + "$", "i");
}

export function estimatedDays(tags: readonly (string | null)[] | null | undefined, region: string) {
  if (!region || !tags) return null;
  const pattern = estimatePattern(region);
  for (const tag of tags) {
    const found = tag?.match(pattern);
    if (found) return Number(found[1]);
  }
  return null;
}

export type Arrival = { region: string; days: number };

// Offer a whole-cart deadline only where every physical line has a seller estimate.
export function commonArrival(tags: readonly (readonly string[] | null | undefined)[]): Arrival[] {
  let shared: Map<string, number> | undefined;
  for (const list of tags) {
    const current = new Map<string, number>();
    for (const tag of list ?? []) {
      const match = typeof tag === "string" && sellerTag.exec(tag);
      if (!match) continue;
      const code = match[1].toUpperCase();
      if (!current.has(code)) current.set(code, Number(match[2]));
    }
    if (!shared) shared = current;
    else for (const [region, days] of shared) {
      const next = current.get(region);
      if (!next) shared.delete(region);
      else shared.set(region, Math.max(days, next));
    }
    if (!shared.size) break;
  }
  return Array.from(shared ?? [], ([region, days]) => ({ region, days }));
}

const regionNames = new Map<string, Intl.DisplayNames>();

export function sellerDeadline(arrivals: readonly Arrival[] | undefined, country: string): number | null {
  if (!arrivals?.length || !country.trim()) return null;
  const target = country.trim().toUpperCase();
  const exact = arrivals.find(row => row.region === target);
  if (exact) return exact.days;
  if (typeof Intl.DisplayNames !== "function") return null;
  for (const language of ["en", "ar", "sv", "fr", "es", "pt"]) {
    const names = regionNames.get(language) ?? new Intl.DisplayNames(language, { type: "region" });
    regionNames.set(language, names);
    const row = arrivals.find(entry => /^[A-Z]{2}$/.test(entry.region) && names.of(entry.region)?.toUpperCase() === target);
    if (row) return row.days;
  }
  return null;
}
