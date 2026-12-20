import { Injectable } from "@nestjs/common";
import { setTimeout as sleep } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { countries } from "../../shared/catalogMoney.js";
import { positiveId, product, productRows, vendorIds, type CatalogRow } from "./products";

// Distinguish confirmed shortages from transport failures or invalid identities.
export class SupplierShortage extends Error {}

const required = z.string().trim().min(1).max(300);
const optional = z.string().trim().max(300).nullish().transform(value => value ?? "");
const shipping = z.object({
  first_name: required, last_name: required, address_1: required, address_2: optional,
  city: required, state: optional, postcode: required, country: z.enum(countries),
  phone: required, email: optional,
});
const line = z.object({ product_id: positiveId, quantity: positiveId, variation_id: positiveId.optional() });
const create = z.object({ order_id: positiveId, line_items: z.array(line).min(1), shipping });
const orderLine = line.extend({ variation_id: z.number().int().nonnegative().nullish() });
const tracking = z.object({
  company: required, number: required, url: optional, status: required, vendor_id: positiveId,
  line_items: z.array(orderLine),
});
const order = z.object({
  id: positiveId, order_id: positiveId.optional(), status: required, paid_at: z.string().nullish(),
  shipping, line_items: z.array(orderLine).min(1),
  tracking_info: z.array(tracking).nullish().transform(value => value ?? []),
});
const amount = z.string().regex(/^\d+(?:\.\d{1,2})?$/);
const label = z.object({ id: positiveId, tracking_number: required, shipping_company: required });
const method = z.object({ id: required, label: required, cost: amount, own_label: z.boolean() });
const checkout = z.object({
  order_id: positiveId, status: required, currency: required, editable: z.boolean(), payable: z.boolean(),
  vendors: z.array(z.object({
    id: positiveId, selected_method: required.nullable(), own_label: z.boolean(),
    methods: z.array(method), labels: z.array(label),
  })).min(1),
  totals: z.object({ shipping: amount, total: amount, duties: amount }),
});
const upload = z.object({
  vendor_ids: z.array(positiveId).length(1),
  tracking_number: required, shipping_company: required,
  file_name: z.string().regex(/^[\w.-]{1,120}\.pdf$/i), file_type: z.literal("application/pdf"),
  file: z.string().max(8_000_000).startsWith("JVBERi0").pipe(z.base64()),
});
const uploaded = z.object({ labels: z.array(label.extend({ vendor_id: positiveId })).min(1) });
const selection = z.object({
  shipping_methods: z.array(z.object({ vendor_id: positiveId, method_id: required })).length(1),
});

export type SupplierOrder = z.output<typeof order>;
export type CreateOrder = z.input<typeof create>;
export type UploadLabel = z.input<typeof upload>;
export type SupplierCheckout = z.output<typeof checkout>;
type ExpectedSku = Pick<CatalogRow, "bgVendorId" | "bgHsCode"> &
  Partial<Pick<CatalogRow, "SKU" | "bgReturnable" | "sizes" | "colors" | "bgEan">>;
export class SupplierRejected extends Error {}

function checkedInput<Schema extends z.ZodType>(schema: Schema, input: unknown): z.output<Schema> {
  const validated = schema.safeParse(input);
  if (!validated.success) throw new SupplierRejected("BG_INVALID_REQUEST");
  return validated.data;
}

export async function* bytes(response: Response, maxBytes: number): AsyncGenerator<Uint8Array> {
  if (!response.body) throw new Error("BG_MISSING_BODY");
  const reader = response.body.getReader();
  let length = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) return;
      length += chunk.value.byteLength;
      if (length > maxBytes) throw new Error("BG_SIZE_LIMIT");
      yield chunk.value;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

async function decode<Schema extends z.ZodType>(schema: Schema, response: Response): Promise<z.output<Schema>> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of bytes(response, 16 * 1024 * 1024)) chunks.push(chunk);
  try {
    const data: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return schema.parse(data);
  } catch {
    // Invalid success responses are ambiguous for writes. They must be reconciled.
    throw new Error("BG_INVALID_RESPONSE");
  }
}

function delayForRetry(response: Response | undefined, attempt: number): number {
  const header = response?.headers.get("retry-after");
  if (header) {
    const delay = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
    if (delay > 60_000) throw new Error("BG_RATE_LIMIT");
    if (delay > 0) return delay;
  }
  return 1000 * (2 ** attempt);
}

export function supplierWritesApproved() {
  const { BG_WRITES_APPROVED, APP_ENV, LIVE_PAYMENTS_APPROVED, STRIPE_MODE } = process.env;
  return BG_WRITES_APPROVED === "true" && APP_ENV === "production" &&
    LIVE_PAYMENTS_APPROVED === "true" && STRIPE_MODE === "live";
}

export function supplierCredentials(): { token: string; store: string } | undefined {
  const token = process.env.BG_API_TOKEN?.trim();
  const store = process.env.BG_STORE_ID ?? "";
  if (token && /^[!-~]{1,4096}$/.test(token) && /^[1-9]\d*$/.test(store) && Number.isSafeInteger(Number(store))) {
    return { token, store };
  }
}

function requireWriteAccess() {
  if (!supplierWritesApproved()) {
    throw new SupplierRejected("BG_WRITES_DISABLED");
  }
}

@Injectable()
export class BrandsGatewayClient {
  private nextRequest = 0;

  private async throttle() {
    // Shopwoo v1 allows 60 requests per minute, including retries.
    const now = Date.now();
    const slot = Math.max(now, this.nextRequest);
    this.nextRequest = slot + 1050;
    if (slot > now) await sleep(slot - now);
  }

  private async request(path: string, method: "GET" | "POST" | "PATCH" = "GET", data?: object) {
    if (method !== "GET") requireWriteAccess();
    const credentials = supplierCredentials();
    if (!credentials) throw new SupplierRejected("BG_CREDENTIALS_REQUIRED");
    const { token, store } = credentials;
    const url = new URL("https://nova.shopwoo.com/api/v1/" + path);
    url.searchParams.set("store_id", store);
    for (let attempt = 0; ; attempt++) {
      await this.throttle();
      const response = await fetch(url, {
        method, redirect: "manual", signal: AbortSignal.timeout(path.startsWith("csv/") ? 120_000 : 20_000),
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        ...(data ? { body: JSON.stringify(data) } : {}),
      }).catch(() => undefined);
      if (response?.ok || (response?.status === 302 && path.startsWith("csv/"))) return response;
      await response?.body?.cancel().catch(() => undefined);
      if (response && [400, 401, 403, 404, 422].includes(response.status)) {
        throw new SupplierRejected("BG_REJECTED_" + response.status);
      }
      const temporary = !response || response.status === 429 || response.status >= 500;
      if (method !== "GET" || attempt >= 2 || !temporary) throw new Error("BG_UNCONFIRMED_RESPONSE");
      await sleep(delayForRetry(response, attempt));
    }
  }

  async *catalog() {
    const allowed = vendorIds();
    let pages = 1;
    let total = 0;
    let received = 0;
    for (let page = 1; page <= pages; page++) {
      const response = await this.request("products?per_page=50&page=" + page);
      const pageCount = Number(response.headers.get("X-SW-TotalPages"));
      const itemCount = Number(response.headers.get("X-SW-Total"));
      if (!Number.isSafeInteger(pageCount) || pageCount < 1 || pageCount > 10_000 ||
          !Number.isSafeInteger(itemCount) || itemCount < 1 ||
          (page > 1 && (pages !== pageCount || total !== itemCount))) {
        await response.body?.cancel();
        throw new Error("BG_INCOMPLETE_SNAPSHOT");
      }
      pages = pageCount;
      total = itemCount;
      const products = await decode(z.array(product).min(1), response);
      received += products.length;
      for (const item of products) yield* productRows(item, allowed);
    }
    if (received !== total) throw new Error("BG_INCOMPLETE_SNAPSHOT");
  }

  async recheck(bgProductId: number, bgVariationId: number, quantity: number, expectedCostCents: number,
    expected?: ExpectedSku): Promise<number> {
    const id = checkedInput(positiveId, bgProductId);
    checkedInput(positiveId, quantity);
    const item = await decode(product, await this.request("products/" + id));
    const selected = [...productRows(item, vendorIds())].find(row => row.bgVariationId === bgVariationId);
    if (item.id !== id || !selected) throw new Error("BG_PRODUCT_CHANGED");
    if (selected.bgCostCents !== expectedCostCents) throw new Error("BG_PRICE_CHANGED");
    if (expected) {
      if (selected.bgVendorId !== expected.bgVendorId || selected.bgHsCode !== expected.bgHsCode) {
        throw new Error("BG_PRODUCT_CHANGED");
      }
      for (const field of ["SKU", "bgReturnable", "bgEan", "sizes", "colors"] as const) {
        if (expected[field] !== undefined && !isDeepStrictEqual(selected[field], expected[field])) {
          throw new Error("BG_PRODUCT_CHANGED");
        }
      }
    }
    if (selected.stockQuantity < quantity) throw new SupplierShortage("BG_OUT_OF_STOCK");
    return selected.stockQuantity;
  }

  async csv(): Promise<Response> {
    const version = process.env.BG_CSV_VERSION?.trim();
    const query = version ? "?version=" + checkedInput(positiveId, Number(version)) : "";
    return this.request("csv/download" + query);
  }

  async createOrder(input: CreateOrder): Promise<SupplierOrder> {
    return decode(order, await this.request("orders", "POST", checkedInput(create, input)));
  }

  async getOrder(id: number): Promise<SupplierOrder> {
    const result = await decode(order, await this.request("orders/" + checkedInput(positiveId, id)));
    if (result.id !== id) throw new Error("BG_WRONG_ORDER");
    return result;
  }

  async getCheckout(id: number): Promise<SupplierCheckout> {
    const path = "orders/" + checkedInput(positiveId, id) + "/checkout-options";
    const result = await decode(checkout, await this.request(path));
    if (result.order_id !== id) throw new Error("BG_WRONG_ORDER");
    return result;
  }

  async patchCheckout(id: number, vendorId: number, methodId: string): Promise<SupplierCheckout> {
    const path = "orders/" + checkedInput(positiveId, id) + "/checkout";
    const data = checkedInput(selection, { shipping_methods: [{ vendor_id: vendorId, method_id: methodId }] });
    const result = await decode(checkout, await this.request(path, "PATCH", data));
    if (result.order_id !== id) throw new Error("BG_WRONG_ORDER");
    return result;
  }

  async uploadLabel(id: number, input: UploadLabel): Promise<void> {
    const path = "orders/" + checkedInput(positiveId, id) + "/shipping-labels";
    const data = checkedInput(upload, input);
    const result = await decode(uploaded, await this.request(path, "POST", data));
    if (!result.labels.some(entry => entry.vendor_id === data.vendor_ids[0] &&
      entry.tracking_number === data.tracking_number && entry.shipping_company === data.shipping_company)) {
      throw new Error("BG_UNCONFIRMED_LABEL");
    }
  }
}
