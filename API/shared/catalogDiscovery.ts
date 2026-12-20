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
export function estimatePattern(region: string) {
  if (!/^[A-Z]{2}$/.test(region)) throw new RangeError("Invalid delivery region");
  return new RegExp("^eta:" + region + ":([1-9]|[1-8][0-9]|90)$", "i");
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
