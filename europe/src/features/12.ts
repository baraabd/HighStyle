import { z } from "zod";
import { type Feature } from "../core.ts";
const trend = z.object({
  keyword: z.string().min(1),
  searchMomentumIndex: z.number().min(0).max(100),
  activeEuAdCount: z.int().nonnegative(),
});
export function isTrendLaunchReady(input: z.infer<typeof trend>) {
  const t = trend.parse(input);
  return t.searchMomentumIndex >= 55 && t.activeEuAdCount >= 10;
}
export function auditCompetitorStack(
  domain: string,
  headersMap: Record<string, string>,
  scriptSignatures: string[],
) {
  const evidence = [...Object.values(headersMap), ...scriptSignatures]
    .join(" ")
    .toLowerCase();
  return {
    domain,
    hasKlarna: evidence.includes("klarna"),
    hasStripe: evidence.includes("stripe"),
    hasServerSideTracking: /stape|gtm-server/.test(evidence),
    consentSignal: /ad_user_data|consent.mode/.test(evidence),
    detectedAnalytics: ["posthog", "clarity", "ga4", "meta"].filter((name) =>
      evidence.includes(name),
    ),
  };
}
const sample = z.object({
  domain: z.hostname(),
  headers: z.record(z.string(), z.string()),
  scripts: z.array(z.string()),
  trend,
});
export default {
  title: "Market comparison",
  description:
    "Compare supplied public technology labels and seasonal signals. Omit cookies and credentials. Matches are indicative only.",
  example: [
    {
      domain: "example.org",
      headers: {},
      scripts: [],
      trend: {
        keyword: "NFC ring",
        searchMomentumIndex: 55,
        activeEuAdCount: 10,
      },
    },
  ],
  async run(input) {
    return z
      .array(sample)
      .max(20)
      .parse(input)
      .map((s) => ({
        ...auditCompetitorStack(s.domain, s.headers, s.scripts),
        keyword: s.trend.keyword,
        launchReady: isTrendLaunchReady(s.trend),
      }));
  },
} satisfies Feature;
