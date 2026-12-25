import { z } from "zod";
import { cents, type Feature } from "../core.ts";
const telemetry = z.object({
  route: z.string().regex(/^\/[a-zA-Z0-9_/-]*$/),
  sessions: cents,
  rageClicks: cents,
  deadClicks: cents,
  avgScrollPercent: z.number().min(0).max(100),
});
export type ClarityPageTelemetry = z.infer<typeof telemetry>;
export function analyzeCroFriction(input: ClarityPageTelemetry) {
  const { route, sessions, rageClicks, deadClicks, avgScrollPercent } =
    telemetry.parse(input);
  const category = route.split("/")[1];
  const safeRoute = ["products", "checkout", "cart", "collections"].includes(
    category,
  )
    ? "/" + category
    : "/other";
  const rate = (rageClicks + deadClicks) / Math.max(sessions, 1);
  if (!sessions)
    return {
      route: safeRoute,
      severity: "low",
      recommendedFocus: "Collect sessions before testing",
    };
  if (rate >= 0.08 || avgScrollPercent < 35)
    return {
      route: safeRoute,
      severity: "high",
      recommendedFocus:
        "Check unresponsive controls and visible purchase assurances",
    };
  if (rate >= 0.03)
    return {
      route: safeRoute,
      severity: "medium",
      recommendedFocus: "Test earlier sizing and delivery details",
    };
  return {
    route: safeRoute,
    severity: "low",
    recommendedFocus: "Test a complementary bundle",
  };
}
export default {
  title: "Conversion friction",
  description:
    "Import aggregate page metrics only. Results keep the route family and discard identifiers.",
  example: [
    {
      route: "/products",
      sessions: 100,
      rageClicks: 6,
      deadClicks: 4,
      avgScrollPercent: 60,
    },
  ],
  async run(input) {
    const priority = ["high", "medium", "low"];
    return z
      .array(telemetry)
      .parse(input)
      .map(analyzeCroFriction)
      .sort(
        (a, b) => priority.indexOf(a.severity) - priority.indexOf(b.severity),
      );
  },
} satisfies Feature;
