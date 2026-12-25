import { it, expect } from "vitest";
import { resolveEdgePolicy as policy, forward } from "../src/edge.ts";
it("limits immutable caching to static assets", () => {
  expect(policy("/api/webhooks/stripe")).toMatchObject({
    bypassBotChallenge: true,
    cacheControl: "no-store, must-revalidate",
  });
  expect(policy("/checkout/session").cacheControl).toBe("private, no-store");
  expect(policy("/assets/ring-hero.webp").cacheControl).toContain("immutable");
  expect(policy("/api/webhooks/stripe/fake").bypassBotChallenge).toBe(false);
  expect(policy("/account").cacheControl).toContain("no-store");
});
it("protects personalized responses and limits risky checkout traffic", async () => {
  const response = await forward(
    new Request("https://example.org/catalog"),
    async () => new Response("private", { headers: { "Set-Cookie": "a=b" } }),
  );
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  const request = Object.assign(new Request("https://example.org/checkout"), {
    cf: { botManagement: { score: 1 } },
  });
  expect((await forward(request, async () => new Response("ok"))).status).toBe(
    429,
  );
});
