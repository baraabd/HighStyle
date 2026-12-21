import { z } from "zod";
import { CJ_MAX_VARIANTS } from "../shared/cjCountries.js";
import { CJ_COUNTRIES, cjId } from "./catalogPolicy";
import { CjApiError, type CjClient } from "./client";

const text = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\x00-\x1f\x7f]+$/);
const number = text(100);
const tracking = z.string().regex(/^[A-Za-z0-9._-]{1,64}$/);
const carrier = text(50);
const freightInput = z.object({
  fromCountryCode: z.enum(CJ_COUNTRIES),
  shippingCountryCode: z.string().regex(/^[A-Z]{2}$/),
  shippingZip: text(20).optional(),
  products: z.array(z.object({ vid: cjId.max(50), quantity: z.int().positive() })).min(1).max(CJ_MAX_VARIANTS),
});
const orderInput = freightInput.extend({
  orderNumber: number, shippingZip: text(20), shippingCountry: text(50),
  shippingProvince: text(50).optional(), shippingCity: text(50), shippingPhone: text(20).optional(),
  shippingCustomerName: text(50), shippingAddress: text(500), shippingAddress2: text(500).optional(),
  logisticName: carrier.optional(),
});
const money = z.union([z.number(), z.string().regex(/^\d+(?:\.\d+)?$/).transform(Number)])
  .pipe(z.number().nonnegative());
const quotes = z.array(z.object({
  logisticName: carrier, logisticPrice: money, totalPostageFee: money.nullish(), logisticAging: text(80).nullish(),
}));
const detail = z.object({
  orderId: cjId, cjOrderCode: cjId.or(z.literal("")).nullish(),
  orderNum: number.optional(), orderNumber: number.optional(), isSandbox: z.literal(1),
  orderStatus: text(50), subStatus: text(50).or(z.literal("")).nullish(),
  trackNumber: tracking.or(z.literal("")).nullish(), logisticName: carrier.or(z.literal("")).nullish(),
});

export type CjOrderInput = Omit<z.input<typeof orderInput>, "fromCountryCode"> & { fromCountryCode: string };
export type CjDetail = {
  orderId: string; orderNumber: string; isSandbox: 1; orderStatus: string;
  subStatus?: string; cjOrderCode?: string; trackNumber?: string; logisticName?: string;
};
type Gate = () => Promise<void>;
type Target = 400 | 500 | 600 | 700;
export interface CjOrderService {
  create(input: CjOrderInput, beforePost?: Gate): Promise<string>;
  get(orderId: string): Promise<CjDetail>;
  find(orderNumber: string): Promise<CjDetail | null>;
  simulatePay(orderId: string): Promise<void>;
  updateStatus(orderId: string, targetStatus: Target): Promise<void>;
  updateTrackNumber(orderId: string, trackNumber: string): Promise<void>;
}

function checked<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const validated = schema.safeParse(input);
  if (!validated.success) throw new CjApiError("Invalid CJ order parameters", 400);
  return validated.data;
}

function uncertain(): never {
  throw new CjApiError("Reconcile CJ order before retry", 502, undefined, false, true);
}

export class CjOrders implements CjOrderService {
  constructor(private readonly client: Pick<CjClient, "get" | "post">) {}

  async freight(input: Omit<z.input<typeof freightInput>, "fromCountryCode"> & { fromCountryCode: string }) {
    const data = checked(freightInput, input);
    const result = await this.client.post("/logistic/freightCalculate", {
      startCountryCode: data.fromCountryCode, endCountryCode: data.shippingCountryCode,
      zip: data.shippingZip, products: data.products,
    });
    const parsed = quotes.safeParse(result);
    if (!parsed.success) throw new CjApiError("Invalid CJ freight response", 502, undefined, true);
    return parsed.data.map(row => ({
      logisticName: row.logisticName, priceUsd: row.totalPostageFee ?? row.logisticPrice,
      timeliness: row.logisticAging ?? undefined,
    })).sort((a, b) => a.priceUsd - b.priceUsd || a.logisticName.localeCompare(b.logisticName));
  }

  async create(input: CjOrderInput, beforePost?: Gate) {
    const order = checked(orderInput, input);
    const logisticName = order.logisticName ?? (await this.freight(order))[0]?.logisticName;
    if (!logisticName) throw new CjApiError("No CJ freight option", 422);
    const result = await this.client.post("/shopping/order/createOrderV2", { ...order, logisticName }, beforePost);
    const parsed = z.object({
      orderId: cjId, orderNumber: number.or(z.literal("")).optional(),
      logisticsMiss: z.union([z.boolean(), z.literal("")]).nullish(),
    }).safeParse(result);
    if (!parsed.success || parsed.data.logisticsMiss ||
        (parsed.data.orderNumber && parsed.data.orderNumber !== order.orderNumber)) uncertain();
    return parsed.data.orderId;
  }

  // getOrderDetail accepts a custom order number or a CJ id. Its cjOrderId is
  // a parent payment, while cjOrderCode and orderId identify the actual shipment.
  private async lookup(key: string, byNumber: boolean): Promise<CjDetail | null> {
    const result = await this.client.get("/shopping/order/getOrderDetail", { orderId: key });
    if (result === null) return null;
    const parsed = detail.safeParse(result);
    if (!parsed.success) throw new CjApiError("Invalid CJ sandbox detail", 409);
    const row = parsed.data;
    const orderNumber = row.orderNum || row.orderNumber;
    if (!orderNumber || (row.orderNumber && row.orderNumber !== orderNumber) ||
        (byNumber ? key !== orderNumber : key !== row.orderId && key !== row.cjOrderCode)) {
      throw new CjApiError("CJ order mismatch", 409);
    }
    return {
      isSandbox: 1, orderNumber, orderId: byNumber ? row.cjOrderCode || row.orderId : key,
      orderStatus: row.orderStatus, subStatus: row.subStatus || undefined,
      cjOrderCode: row.cjOrderCode || undefined, trackNumber: row.trackNumber || undefined,
      logisticName: row.logisticName || undefined,
    };
  }

  async get(orderId: string) {
    const row = await this.lookup(checked(cjId, orderId), false);
    if (!row) throw new CjApiError("CJ order not found", 404);
    return row;
  }

  find(orderNumber: string) {
    return this.lookup(checked(number, orderNumber), true);
  }

  private async simulate(action: string, orderId: string, fields: object) {
    const ok = await this.client.post("/shopping/sandbox/" + action, { orderId: checked(cjId, orderId), ...fields });
    if (ok !== true) uncertain();
  }

  simulatePay(orderId: string) {
    return this.simulate("simulatePay", orderId, {});
  }

  updateStatus(orderId: string, targetStatus: Target) {
    return this.simulate("updateStatus", orderId, { targetStatus: checked(z.literal([400, 500, 600, 700]), targetStatus) });
  }

  updateTrackNumber(orderId: string, trackNumber: string) {
    return this.simulate("updateTrackNumber", orderId, { trackNumber: checked(tracking, trackNumber) });
  }
}
