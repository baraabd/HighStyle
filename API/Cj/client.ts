import { createHash, randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { bytes } from "../Gulf/catalog/supplier";
import { cjId } from "./catalogPolicy";

const origin = "https://developers.cjdropshipping.com/api2.0/v1";
const inventoryPaths = new Set(["/product/globalWarehouseList", "/product/stock/getInventoryByPid"]);
const reads = new Set([...inventoryPaths, "/product/listV2", "/product/query", "/shopping/order/getOrderDetail"]);
const simulatePay = "/shopping/sandbox/simulatePay";
const confirmOrder = "/shopping/order/confirmOrder";
const simulation = new Set([simulatePay, "/shopping/sandbox/updateStatus",
  "/shopping/sandbox/updateTrackNumber"]);
const createOrder = "/shopping/order/createOrderV2";
const freight = "/logistic/freightCalculate";
const subscriptions = "/webhook/product/subscribe";
const timeout = 12_000;
const lockLifetime = 60_000; // Two bounded auth exchanges, each with a rate-limit wait.
const token = z.string().regex(/^[!-~]{1,4096}$/);
const credentials = z.object({
  accessToken: token, accessTokenExpiryDate: z.string(),
  refreshToken: token, refreshTokenExpiryDate: z.string(),
});
const envelope = z.object({
  code: z.int(), result: z.boolean().optional(), success: z.boolean().optional(),
  data: z.unknown().optional(), message: z.string().nullish(),
});

type BeforePost = () => Promise<void>;
type Query = Record<string, string | number>;
export interface CjReader { get(path: string, query?: Query): Promise<unknown> }
interface Cache {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, unit: "PX", ttl: number, when: "NX"): Promise<"OK" | null>;
  pttl(key: string): Promise<number>;
  eval(script: string, keys: number, ...args: string[]): Promise<unknown>;
}

export class CjApiError extends Error {
  constructor(message: string, readonly statusCode: number, readonly cjCode?: number,
    readonly isTransient = false, readonly ambiguous = false) {
    super(message);
    this.name = "CjApiError";
  }
}

// Do not forward provider messages, addresses, headers, raw bodies or Redis arguments to logs.
function failure(status: number, code: number | undefined, write: boolean, malformed = false) {
  const limited = status === 429 || code === 429 || code === 1600200;
  const uncertain = status === 0 || status === 408 || status >= 500 || code === 1600000 ||
    code === 408 || (code !== undefined && code >= 500 && code < 600) ||
    code === 1600301 || (malformed && status >= 200 && status < 300);
  const ambiguous = write && !limited && (uncertain || code === 1603003);
  const retry = !ambiguous && (limited || uncertain || code === 1608002);
  return new CjApiError(`CJ request failed (HTTP ${status}, code ${code ?? "unknown"})`, status, code, retry, ambiguous);
}

const release = `
  if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
  return 0`;
// The lock owner alone may publish BOTH rotated credentials. The UUID embedded in
// the access entry lets waiters detect refresh even when CJ reissues the same token.
const publish = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
  redis.call('SET', KEYS[2], ARGV[2], 'PX', ARGV[3])
  redis.call('SET', KEYS[3], ARGV[4], 'PX', ARGV[5])
  return 1`;

function cacheFailure(): never {
  throw new CjApiError("CJ coordination unavailable", 503, undefined, true);
}

function expiry(iso: string, margin: number): string {
  const remaining = Date.parse(iso) - Date.now() - margin;
  if (!Number.isSafeInteger(remaining) || remaining < 1) throw new CjApiError("Invalid CJ token expiry", 502);
  return String(remaining);
}

export class CjClient implements CjReader {
  readonly #key: string;
  readonly #prefix: string;

  constructor(private readonly cache: Cache, apiKey: string, private readonly transport: typeof fetch = fetch) {
    if (!apiKey?.trim()) throw new CjApiError("CJ API key required", 503);
    this.#key = apiKey.trim();
    const id = createHash("sha256").update(this.#key).digest("hex").slice(0, 32);
    this.#prefix = `highstyle:cj:sandbox:{${id}}:`;
  }

  // Free tier: one request per second across API, scanners and workers, including retries.
  private async throttle() {
    const gate = this.#prefix + "rate";
    const deadline = Date.now() + 10_000;
    while (!await this.cache.set(gate, "1", "PX", 1010, "NX")) {
      const remaining = await this.cache.pttl(gate);
      if (remaining === -1 || Date.now() + remaining >= deadline) cacheFailure();
      await sleep(Math.max(10, remaining) + Math.floor(Math.random() * 50));
    }
  }

  private async request(path: string, method: "GET" | "POST" | "PATCH", body: object | undefined,
    access?: string, query?: Query, beforePost?: BeforePost) {
    const url = new URL(origin + path);
    for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, String(value));
    const write = path === createOrder || path === confirmOrder || simulation.has(path);
    await this.throttle().catch(cacheFailure);
    await beforePost?.();
    let status = 0;
    try {
      const response = await this.transport(url, {
        method, signal: AbortSignal.timeout(timeout), redirect: "error",
        headers: { "Content-Type": "application/json", ...(access ? { "CJ-Access-Token": access } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      status = response.status;
      const chunks: Uint8Array[] = [];
      for await (const chunk of bytes(response, 8 * 1024 * 1024)) chunks.push(chunk);
      const parsed = envelope.safeParse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      if (!parsed.success) throw failure(status, undefined, write, true);
      const result = parsed.data;
      // These two documented stock responses return only 'success', not 'result'.
      const ok = result.result ?? (inventoryPaths.has(path) && result.success === true);
      if (!response.ok || result.code !== 200 || !ok || result.success === false) {
        if (path === "/shopping/order/getOrderDetail" && [200, 400, 404].includes(status) && result.code === 1600300 &&
            result.message?.trim().toLowerCase() === "order not found") return null;
        throw failure(status, result.code, write, result.code === 200);
      }
      if (result.data === undefined || result.data === null) throw failure(status, result.code, write, true);
      return result.data;
    } catch (error) {
      if (error instanceof CjApiError) throw error;
      throw failure(status, undefined, write, true);
    }
  }

  private async exchange(refresh: string | null) {
    if (refresh) {
      try {
        return await this.request("/authentication/refreshAccessToken", "POST", { refreshToken: refresh });
      } catch (error) {
        // Only invalid refresh credentials justify another login, never a service outage.
        if (!(error instanceof CjApiError) || error.cjCode !== 1600003) throw error;
      }
    }
    return this.request("/authentication/getAccessToken", "POST", { apiKey: this.#key });
  }

  private async access(rejected?: string): Promise<string> {
    const lock = this.#prefix + "lock", current = this.#prefix + "access", refresh = this.#prefix + "refresh";
    const deadline = Date.now() + lockLifetime;
    const owner = randomUUID();
    try {
      do {
        const cached = await this.cache.get(current);
        if (cached && cached !== rejected) return cached;
        if (!await this.cache.set(lock, owner, "PX", lockLifetime, "NX")) {
          await sleep(175);
          continue;
        }
        try {
          const latest = await this.cache.get(current);
          if (latest && latest !== rejected) return latest;
          const parsed = credentials.safeParse(await this.exchange(await this.cache.get(refresh)));
          if (!parsed.success) throw new CjApiError("Invalid CJ credentials response", 502);
          const data = parsed.data;
          const entry = owner + " " + data.accessToken;
          const committed = await this.cache.eval(publish, 3, lock, current, refresh, owner,
            entry, expiry(data.accessTokenExpiryDate, 300_000), data.refreshToken, expiry(data.refreshTokenExpiryDate, 30_000));
          if (committed !== 1) cacheFailure();
          return entry;
        } finally {
          await this.cache.eval(release, 1, lock, owner);
        }
      } while (Date.now() < deadline);
    } catch (error) {
      if (error instanceof CjApiError) throw error;
    }
    return cacheFailure();
  }

  private async authorized(path: string, body?: object, query?: Query, beforePost?: BeforePost) {
    const method = path === confirmOrder ? "PATCH" : body ? "POST" : "GET";
    const execute = (entry: string) => this.request(path, method, body, entry.slice(entry.indexOf(" ") + 1), query, beforePost);
    const prior = await this.access();
    try {
      return await execute(prior);
    } catch (error) {
      if (!(error instanceof CjApiError) || error.ambiguous || (error.statusCode !== 401 &&
          error.cjCode !== 1600001 && error.cjCode !== 1600002)) throw error;
      return execute(await this.access(prior));
    }
  }

  async get(path: string, query?: Query): Promise<unknown> {
    if (!reads.has(path)) throw new CjApiError("Unsupported CJ read", 400);
    return this.authorized(path, undefined, query);
  }

  // CJ Shopping 1.9 confirms one CREATED order without payment. Never let a
  // caller choose that PATCH directly, submit a parent payment or confirm live data.
  private async paySandbox(body: object) {
    const input = z.strictObject({ orderId: cjId }).safeParse(body);
    if (!input.success) throw new CjApiError("Expected one sandbox order", 400);
    const { orderId } = input.data;
    const remote = await this.get("/shopping/order/getOrderDetail", { orderId });
    const parsed = z.object({
      isSandbox: z.literal(1), orderId: cjId, cjOrderCode: z.string().nullish(),
      orderStatus: z.enum(["CREATED", "IN_CART", "UNPAID"]),
    }).safeParse(remote);
    if (!parsed.success || (parsed.data.orderId !== orderId && parsed.data.cjOrderCode !== orderId)) {
      throw new CjApiError("Unpaid sandbox order required", 409);
    }
    if (parsed.data.orderStatus !== "UNPAID") {
      const confirmed = await this.authorized(confirmOrder, { orderId });
      if (!cjId.safeParse(confirmed).success) throw failure(200, 200, true, true);
    }
    return this.authorized(simulatePay, { orderId });
  }

  async post(path: string, body: object, beforePost?: BeforePost): Promise<unknown> {
    // No runtime flag or caller-supplied field can select live orders or balance payments.
    if (path === createOrder) {
      return this.authorized(path, { ...body, toJSON: undefined, payType: 3, orderFlow: 1, isSandbox: 1 }, undefined, beforePost);
    }
    if (path === simulatePay) return this.paySandbox(body);
    if (path !== freight && !simulation.has(path)) throw new CjApiError("Unsupported CJ action", 400);
    return this.authorized(path, body);
  }

  async subscribe(productIds: string[]): Promise<string[]> {
    const ids = z.array(cjId.max(50)).min(1).max(100).safeParse(productIds);
    if (!ids.success) throw new CjApiError("Invalid product subscription", 400);
    const requested = new Set(ids.data);
    const result = await this.authorized(subscriptions, { productIds: [...requested], subscribeAll: false });
    const data = z.object({ successProductIds: z.array(z.string()), subscribeAll: z.literal(false).optional() }).safeParse(result);
    if (!data.success) throw new CjApiError("Invalid subscription response", 502);
    return [...new Set(data.data.successProductIds)].filter(id => requested.has(id));
  }
}
