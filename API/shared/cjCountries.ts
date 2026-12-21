/** Sandbox recipients are synthetic. Unsupported destinations must fail before payment. */
export const CJ_MAX_VARIANTS = 20;
export const cjDestinations = ["DE", "PL", "FR", "IT", "ES", "SE"] as const;

// Only the country and variant quantities of a test purchase leave HighStyle.
// These non-customer fixtures are deliberately unsuitable for real delivery.
const samples: Record<typeof cjDestinations[number], [string, string, string, string]> = {
  DE: ["Germany", "Berlin", "Berlin", "10115"],
  PL: ["Poland", "Masovian", "Warsaw", "00-001"],
  FR: ["France", "Ile-de-France", "Paris", "75001"],
  IT: ["Italy", "Lazio", "Rome", "00118"],
  ES: ["Spain", "Madrid", "Madrid", "28001"],
  SE: ["Sweden", "Vastra Gotaland", "Gothenburg", "41101"],
};

export function cjSandboxAddress(country: typeof cjDestinations[number]) {
  const [countryName, state, city, postalCode] = samples[country];
  return { street: "1 HighStyle Sandbox Avenue", country, countryName, state, city, postalCode };
}
