const privatePolicy = "private, no-store";
export function resolveEdgePolicy(pathname: string) {
  const webhook = /^\/(?:api\/webhooks|hooks)\/(?:stripe|shipping)$/.test(
    pathname,
  );
  const asset =
    /^\/(?:assets|_next\/static)\/[a-zA-Z0-9_/-]+(?:\.[a-zA-Z0-9_-]+)*\.(?:webp|avif|png|jpg|mp4|css|js|woff2)$/.test(
      pathname,
    );
  const cacheControl = webhook
    ? "no-store, must-revalidate"
    : asset
      ? "public, max-age=31536000, immutable"
      : pathname === "/catalog"
        ? "public, max-age=60, s-maxage=300, stale-while-revalidate=600"
        : privatePolicy;
  return { pathPrefix: pathname, cacheControl, bypassBotChallenge: webhook };
}
export function risk(path: string, score?: number) {
  if (resolveEdgePolicy(path).bypassBotChallenge) return "verify-signature";
  if (score === undefined) return "unknown";
  return score < 10 && /^\/(?:checkout|cart|api)(?:\/|$)/.test(path)
    ? "rate-limit"
    : "allow";
}
type EdgeRequest = Request & { cf?: { botManagement?: { score?: number } } };
export async function forward(req: EdgeRequest, origin: typeof fetch) {
  const url = new URL(req.url);
  const policy = resolveEdgePolicy(url.pathname);
  if (risk(url.pathname, req.cf?.botManagement?.score) === "rate-limit")
    return new Response("Retry later", {
      status: 429,
      headers: { "Cache-Control": privatePolicy, "Retry-After": "60" },
    });
  const original = await origin(req);
  const headers = new Headers(original.headers);
  const sensitive =
    req.method !== "GET" ||
    original.status !== 200 ||
    !!url.search ||
    req.headers.has("cookie") ||
    req.headers.has("authorization") ||
    headers.has("set-cookie") ||
    /no-store|private|no-cache/i.test(headers.get("cache-control") ?? "") ||
    headers.get("vary") === "*";
  headers.set("Cache-Control", sensitive ? privatePolicy : policy.cacheControl);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return new Response(original.body, {
    status: original.status,
    statusText: original.statusText,
    headers,
  });
}
export default {
  fetch(request: EdgeRequest) {
    return forward(request, fetch);
  },
};
