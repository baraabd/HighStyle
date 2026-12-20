import { isIP } from "node:net";

/** Keep development/test APIs on loopback; preserve hosted binding by default. */
function resolveListenHost(env: { NODE_ENV?: string; APP_ENV?: string; API_BIND_HOST?: unknown } = process.env) {
  const local = ["development", "test"].includes(env.NODE_ENV ?? "") || env.APP_ENV === "development";
  const requested = env.API_BIND_HOST;
  if (requested === undefined || requested === "") return local ? "127.0.0.1" : undefined;
  if (typeof requested !== "string" || !isIP(requested)) {
    throw new Error("API_BIND_HOST must be an IPv4 or IPv6 address, not a URL or hostname");
  }
  if (local && !["127.0.0.1", "::1"].includes(requested)) {
    throw new Error("Development and test APIs must bind to 127.0.0.1 or ::1");
  }
  return requested;
}

export { resolveListenHost };
