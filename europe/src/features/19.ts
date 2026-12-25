import { z } from "zod";
import { type Feature } from "../core.ts";
import { resolveEdgePolicy, risk } from "../edge.ts";
export default {
  title: "Edge policy",
  description:
    "Simulate a public GET by path. Signed webhook routes skip browser challenges. Unknown routes stay private.",
  example: { path: "/api/webhooks/stripe", score: 4 },
  async run(input) {
    const { path, score } = z
      .object({
        path: z.string().startsWith("/"),
        score: z.int().min(1).max(99).optional(),
      })
      .parse(input);
    return { ...resolveEdgePolicy(path), decision: risk(path, score) };
  },
} satisfies Feature;
