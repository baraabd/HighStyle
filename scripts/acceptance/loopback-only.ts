/**
 * Preloaded only by local browser and recovery stages. Next dev performs a
 * registry version lookup even with telemetry off. Reject external TCP hosts
 * before Node can resolve them, including redirects and non-fetch clients.
 */
import { Socket } from "node:net";

const loopback = new Set(["127.0.0.1", "::1", "[::1]", "localhost"]);
const localFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  if (!loopback.has(url.hostname)) throw new Error("Non-loopback fetch denied during local acceptance");
  return localFetch(input, init);
};

Socket.prototype.connect = new Proxy(Socket.prototype.connect, {
  apply(connect, socket: Socket, args: unknown[]) {
    // net.connect and TLS may pass a pre-normalized [options, callback] tuple.
    const [options, second] = Array.isArray(args[0]) ? args[0] as unknown[] : args;
    const host = typeof options === "object" && options !== null
      ? "host" in options ? options.host : undefined
      : typeof second === "string" ? second : undefined;
    if (host !== undefined && (typeof host !== "string" || !loopback.has(host))) {
      throw new Error("Non-loopback connection denied during local acceptance");
    }
    return Reflect.apply(connect, socket, args);
  },
});
