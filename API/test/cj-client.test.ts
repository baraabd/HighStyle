import test from "node:test";
import assert from "node:assert/strict";
import { CjApiError, CjClient } from "../Cj/client";
import { CjOrders, type CjOrderInput } from "../Cj/orders";

// Model atomic ownership and credential publication, skipping the inter-call sleep.
class Cache {
  readonly values = new Map<string, string>();
  readonly lifetimes: number[] = [];
  readonly slots: number[] = [];
  async get(key: string) { return this.values.get(key) ?? null; }
  async pttl() { return -1; }
  async set(key: string, value: string, _unit: "PX", ttl: number) {
    if (this.values.has(key)) return null;
    if (key.endsWith(":rate")) this.slots.push(ttl);
    else this.values.set(key, value);
    return "OK" as const;
  }
  async eval(_script: string, count: number, lock: string, ...args: string[]) {
    if (this.values.get(lock) !== args[count - 1]) return 0;
    if (count === 1) this.values.delete(lock);
    else {
      const [access, refresh, , entry, first, token, second] = args;
      this.values.set(access, entry);
      this.values.set(refresh, token);
      this.lifetimes.push(Number(first), Number(second));
    }
    return 1;
  }
}

function tokens(value: string) {
  const expiry = new Date(Date.now() + 3_600_000).toISOString();
  return { accessToken: value, refreshToken: "refresh-" + value, accessTokenExpiryDate: expiry, refreshTokenExpiryDate: expiry };
}
function ok(data: unknown) { return Response.json({ code: 200, result: true, data }); }
function fail(code: number, status = 200, message = "private customer information") {
  return Response.json({ code, message, result: false, data: null }, { status });
}

function harness(...responses: (Response | Error)[]) {
  const cache = new Cache();
  const calls: { url: URL; method?: string; access: string | null; body: unknown; redirect?: string }[] = [];
  const execute: typeof fetch = async (target, init) => {
    const url = new URL(String(target));
    calls.push({
      url, access: new Headers(init?.headers).get("CJ-Access-Token"),
      body: init?.body ? JSON.parse(String(init.body)) : undefined, method: init?.method, redirect: init?.redirect,
    });
    const result = responses.shift();
    if (!result || result instanceof Error) throw result ?? new Error("Unplanned call");
    return result;
  };
  const make = () => new CjClient(cache, "sandbox-fixture", execute);
  const client = make();
  return { client, make, cache, calls, orders: new CjOrders(client) };
}

const purchase: CjOrderInput = {
  shippingCountry: "Sweden", shippingCountryCode: "SE", shippingZip: "41101", shippingCity: "Gothenburg",
  shippingAddress: "1 Test Street", shippingCustomerName: "Sample", fromCountryCode: "PL", orderNumber: "HS-123",
  products: [{ vid: "v-1", quantity: 2 }],
};
const order = { orderId: "123", orderNum: "HS-123", cjOrderCode: "SD456", isSandbox: 1, orderStatus: "CREATED" };
const catalog = "/product/query";

test("CJ credentials rotate once across concurrent workers, cache precedes expiry and all calls share a rate gate", async () => {
  const { client, make, cache, calls } = harness(ok(tokens("first")), ok(1), ok(2), ok(3));
  assert.deepEqual(await Promise.all([client.get(catalog), make().get(catalog), make().get(catalog)]), [1, 2, 3]);
  assert.equal(calls.length, 4);
  assert.deepEqual(calls.map(row => row.access), [null, "first", "first", "first"]);
  assert.deepEqual(calls[0].body, { apiKey: "sandbox-fixture" });
  assert.equal(cache.slots.length, calls.length);
  assert.ok(cache.slots.every(ttl => ttl >= 1000));
  assert.ok(cache.lifetimes[0] <= 3_300_000 && cache.lifetimes[0] > 0 && cache.lifetimes[1] > cache.lifetimes[0]);
  assert.ok([...cache.values.keys()].every(key => !key.includes("sandbox-fixture") && !key.endsWith(":lock")));
});

test("CJ stale lock owner cannot publish credentials or release another worker's lease", async () => {
  const cache = new Cache();
  const client = new CjClient(cache, "lost-lock", async () => {
    const [lock] = cache.values.keys();
    cache.values.set(lock, "new-owner");
    return ok(tokens("stale"));
  });
  await assert.rejects(client.get(catalog), { isTransient: true });
  assert.deepEqual([...cache.values.values()], ["new-owner"]);
});

test("CJ renews only on explicit auth rejection, retries once even if the second rejection is in JSON", async () => {
  const { client, calls } = harness(ok(tokens("a")), new Response(null, { status: 401 }), ok(tokens("b")), fail(1600001));
  await assert.rejects(client.get(catalog), { cjCode: 1600001, isTransient: false });
  assert.deepEqual(calls.map(row => row.access), [null, "a", null, "b"]);
  assert.deepEqual(calls[2].body, { refreshToken: "refresh-a" });
  assert.ok(calls[2].url.pathname.endsWith("/authentication/refreshAccessToken"));
});

test("CJ falls back to API key only for invalid refresh credentials, never on a service outage", async () => {
  const { client, calls } = harness(ok(tokens("a")), Response.json({ code: 1600002, result: false }), fail(1600003), ok(tokens("b")), ok("done"),
    fail(1600001), fail(1600000, 503));
  assert.equal(await client.get(catalog), "done");
  await assert.rejects(client.get(catalog), { statusCode: 503, isTransient: true });
  assert.equal(calls.length, 7);
  assert.equal(calls[4].access, "b");
});

test("CJ allowlist, stock response variant and targeted product subscriptions", async () => {
  const { client, calls } = harness(ok(tokens("a")), Response.json({ code: 200, success: true, data: [] }),
    ok({ successProductIds: ["a", "not-requested"], failProductIds: ["b"], subscribeAll: false }));
  await assert.rejects(client.get("https://other.invalid/query"), CjApiError);
  await assert.rejects(client.post("/shopping/pay/payBalance", {}), CjApiError);
  await assert.rejects(client.post("/shopping/order/confirmOrder", {}), CjApiError);
  await assert.rejects(client.subscribe(Array.from({ length: 101 }, () => "a")), CjApiError);
  assert.equal(calls.length, 0);
  assert.deepEqual(await client.get("/product/globalWarehouseList"), []);
  assert.deepEqual(await client.subscribe(["a", "b"]), ["a"]);
  assert.deepEqual(calls[2].body, { productIds: ["a", "b"], subscribeAll: false });
});

test("CJ quotes available shipping from real variant quantities and forces sandbox, create-only and the selected route", async () => {
  const { orders, calls } = harness(ok(tokens("a")), ok([
    { logisticName: "A", logisticPrice: 3, totalPostageFee: 6 },
    { logisticName: "B", logisticPrice: "4.90" },
  ]), ok({ orderId: "SD456", orderNumber: purchase.orderNumber }));
  const input = { ...purchase, payType: 2, isSandbox: 0, email: "private" };
  assert.equal(await orders.create(input), "SD456");
  assert.deepEqual(calls[1].body, { startCountryCode: "PL", endCountryCode: "SE", zip: "41101", products: purchase.products });
  assert.deepEqual(calls[2].body, { ...purchase, logisticName: "B", payType: 3, orderFlow: 1, isSandbox: 1 });
  assert.ok(calls.every(row => row.url.origin === "https://developers.cjdropshipping.com" && row.redirect === "error"));
  assert.ok(calls[2].url.pathname.endsWith("/shopping/order/createOrderV2"));
});

test("CJ dispatch rechecks pause after quoting and refuses unavailable routes or non-European inventory", async () => {
  const { orders, calls } = harness(ok(tokens("a")), ok([]), ok([{ logisticName: "DHL", logisticPrice: 0 }]));
  await assert.rejects(orders.create({ ...purchase, fromCountryCode: "CN" }), { statusCode: 400 });
  await assert.rejects(orders.create(purchase), { statusCode: 422 });
  const paused = new Error("paused");
  await assert.rejects(orders.create(purchase, async () => { throw paused; }), paused);
  assert.equal(calls.length, 3);
});

test("CJ distinguishes retryable reads and explicit throttling from ambiguous writes without leaking error text", async () => {
  const { orders, client, calls } = harness(ok(tokens("a")), new Response("private", { status: 503 }),
    fail(1600200, 429), fail(1600300), new Error("private"), new Response("<html/>"), fail(1600000, 503), ok({}));
  const send = () => orders.create({ ...purchase, logisticName: "DHL" });
  await assert.rejects(client.get(catalog), { statusCode: 503, isTransient: true, ambiguous: false });
  await assert.rejects(send(), { statusCode: 429, isTransient: true, ambiguous: false });
  await assert.rejects(send(), (error: unknown) => error instanceof CjApiError && !error.message.includes("private")
    && !error.isTransient && !error.ambiguous && error.cjCode === 1600300);
  for (let i = 0; i < 4; i++) await assert.rejects(send(), { isTransient: false, ambiguous: true });
  assert.equal(calls.length, 8);
});

test("CJ maps custom numbers and secondary CJ codes, rejecting live, missing or mismatched orders", async () => {
  const { orders, calls } = harness(ok(tokens("a")), ok({ ...order, orderStatus: "UNSHIPPED", subStatus: "PENDING" }),
    ok(order), ok({ ...order, isSandbox: 0 }), ok(order), fail(1600300, 400, "Order not found"), fail(1600300));
  const result = await orders.find("HS-123");
  assert.equal(calls[1].url.searchParams.get("orderId"), "HS-123");
  assert.equal(result?.orderId, "SD456");
  assert.equal(result?.subStatus, "PENDING");
  assert.equal((await orders.get("123")).orderNumber, "HS-123");
  await assert.rejects(orders.get("123"), { statusCode: 409 });
  await assert.rejects(orders.find("different"), { statusCode: 409 });
  assert.equal(await orders.find("missing"), null);
  await assert.rejects(orders.find("malformed"), { cjCode: 1600300 });
});

test("CJ confirmation only for the matching sandbox order, then simulation endpoints only", async () => {
  const { orders, calls } = harness(ok(tokens("x")), ok({ ...order, isSandbox: 0 }), ok(order),
    ok(order), ok("123"), ok(true), ok(true), ok(true));
  await assert.rejects(orders.simulatePay("123"), { statusCode: 409 });
  await assert.rejects(orders.simulatePay("different"), { statusCode: 409 });
  assert.equal(calls.length, 3);
  await orders.simulatePay("SD456");
  await orders.updateStatus("SD456", 400);
  await orders.updateTrackNumber("SD456", "TEST-123");
  assert.equal(calls[4].method, "PATCH");
  assert.deepEqual(calls.slice(4).map(row => row.url.pathname.split("/").at(-1)),
    ["confirmOrder", "simulatePay", "updateStatus", "updateTrackNumber"]);
  assert.deepEqual(calls[6].body, { orderId: "SD456", targetStatus: 400 });
  assert.deepEqual(calls[7].body, { orderId: "SD456", trackNumber: "TEST-123" });
});

test("CJ ignores caller-supplied payment flags even at the transport boundary and reconciles inconsistent success", async () => {
  const { client, calls } = harness(ok(tokens("first")), Response.json({ code: 200, success: true, data: {} }));
  await assert.rejects(client.post("/shopping/order/createOrderV2", {
    ...purchase, payType: 2, orderFlow: 2, isSandbox: 0, toJSON: () => ({ payType: 2, isSandbox: 0 }),
  }), { ambiguous: true, isTransient: false });
  assert.deepEqual(calls[1].body, { ...purchase, payType: 3, orderFlow: 1, isSandbox: 1 });
  assert.equal(calls.length, 2);
});

test("CJ never caches expired credentials or stores a token beyond its safe lifetime", async () => {
  const { client, calls, cache } = harness(ok({ ...tokens("expired"), accessTokenExpiryDate: new Date().toISOString() }));
  await assert.rejects(client.get(catalog), { statusCode: 502 });
  assert.equal(cache.values.size, 0);
  assert.equal(calls.length, 1);
});
