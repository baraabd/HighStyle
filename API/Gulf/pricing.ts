import { createHash } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { z } from "zod";
import { carrier } from "../Domain/shipment";
import { supplierCredentials, supplierWritesApproved } from "./catalog/supplier";
import { configuration as tapConfiguration } from "./tap/config";
import { stripeCheckoutReady } from "../Services/stripeClient";

import CustomError = require("../Utilities/CustomError");
import { countries, currencies, scaleFor, type Country } from "../shared/catalogMoney.js";
export { scaleFor };

export const country = z.enum(countries);
export { carrier };
const rates = z.int().min(0).max(10_000);
const positive = z.int().positive();
export const methodIdTemplate = z.string().trim().min(1).max(150).regex(/^(?:[a-zA-Z0-9_:.-]|\{order_id\}|\{vendor_id\})+$/);
const shippingLane = z.strictObject({
  carrier,
  methodId: methodIdTemplate,
  daysMin: positive.max(60), daysMax: positive.max(90),
  shippingCents: z.int().min(0).max(1_000_000),
  ownLabel: z.boolean().default(false), terms: z.enum(["DAP", "DDP"]).default("DAP"),
  ddpCoverageRef: z.string().trim().min(1).max(120).optional(),
}).refine(lane => lane.daysMax >= lane.daysMin);
type Lane = z.infer<typeof shippingLane>;
function hasCoverage(lane: Lane) {
  return lane.terms === "DAP" || (lane.ownLabel && Boolean(lane.ddpCoverageRef?.trim()));
}
export const rule = z.strictObject({
  country, expiresAt: z.iso.datetime(), fxMicros: positive.max(100_000_000),
  bufferBps: rates, markupBps: z.int().min(0).max(100_000),
  feeBps: rates.max(3000), vatBps: rates, dutyBps: rates,
  exemptionMinor: z.int().min(0).max(100_000_000),
  customsNote: z.string().trim().min(1).max(400),
  provider: z.enum(["STRIPE", "TAP"]),
  methods: z.array(z.enum(["CARD", "APPLE_PAY", "MADA", "KNET", "BENEFIT", "OMANNET", "TABBY", "TAMARA", "STC_PAY"]))
    .min(1).refine(methods => new Set(methods).size === methods.length),
  lanes: z.array(shippingLane.refine(hasCoverage)).min(1).max(12),
}).refine(r => new Set(r.lanes.map(lane => lane.methodId)).size === r.lanes.length);
type Rule = z.infer<typeof rule>;
export function check(value: unknown, message: string, status = 400): asserts value {
  if (!value) throw new CustomError(message, status);
}
export function digest(data: unknown) {
  return createHash("sha256").update(JSON.stringify(data)).digest("hex");
}

// Integer ratios preserve the quote through stock reservation and webhook matching.
// Round half up once to a cent (ten fils/baisa for three-decimal currencies).
function rounded(value: bigint, denominator: bigint, step: bigint): number {
  const quantum = denominator * step;
  const amount = Number((value + quantum / 2n) / quantum * step);
  check(Number.isSafeInteger(amount) && amount >= 0 && amount <= 99_999_999, "Unsupported quote total");
  return amount;
}
function convert(cents: number, markup: number, policy: Rule) {
  const scale = scaleFor(currencies[policy.country]);
  const numerator = BigInt(cents) * BigInt(scale) * BigInt(policy.fxMicros) * BigInt(10_000 + policy.bufferBps) * BigInt(10_000 + markup);
  return rounded(numerator, 100n * 1_000_000n * 10_000n * BigInt(10_000 - policy.feeBps), BigInt(scale / 100));
}
export function calculate(costCents: number, quantity: number, policy: Rule, lane: Lane) {
  check(hasCoverage(lane), "Missing DDP coverage", 503);
  check(Number.isSafeInteger(costCents) && costCents > 0 && Number.isInteger(quantity) && quantity > 0 && quantity <= 99, "Invalid cost or quantity");
  const currency = currencies[policy.country];
  const scale = scaleFor(currency);
  const unitMinor = convert(costCents, policy.markupBps, policy);
  const shippingMinor = convert(lane.shippingCents, 0, policy);
  const cif = unitMinor * quantity + shippingMinor;
  const tax = (base: number, bps: number) => rounded(BigInt(base) * BigInt(bps), 10_000n, BigInt(scale / 100));
  const dutyMinor = cif < policy.exemptionMinor ? 0 : tax(cif, policy.dutyBps);
  const taxMinor = tax(cif + dutyMinor, policy.vatBps);
  const totalMinor = cif + (lane.terms === "DDP" ? taxMinor + dutyMinor : 0);
  check(unitMinor > 0 && totalMinor >= 50 && totalMinor <= 99_999_999, "Unsupported order amount");
  return { currency, scale, unitMinor, shippingMinor, dutyMinor, taxMinor, totalMinor };
}

@Injectable()
export class PricingService {
  // At most one immutable entry per country. Read the setting and verify expiry on every request.
  private readonly rates = new Map<Country, { source: string; expires: number; policy: Rule }>();

  policy(destination: unknown): Rule {
    const code = country.safeParse(destination);
    check(code.success, "Unsupported destination");
    const source = process.env["GULF_RATE_" + code.data] ?? "null";
    const cached = this.rates.get(code.data);
    if (cached?.source === source && cached.expires > Date.now()) return cached.policy;
    this.rates.delete(code.data);
    let raw: unknown;
    try { raw = JSON.parse(source); }
    catch { throw new CustomError("Invalid shipping configuration", 503); }
    const result = rule.safeParse(raw);
    const expires = result.success ? Date.parse(result.data.expiresAt) : NaN;
    check(result.success && result.data.country === code.data && expires > Date.now(),
      "Destination rates unavailable or expired", 503);
    const policy = result.data;
    policy.lanes.forEach(lane => Object.freeze(lane));
    Object.freeze(policy.lanes);
    Object.freeze(policy.methods);
    Object.freeze(policy);
    this.rates.set(code.data, {source, expires, policy});
    return policy;
  }

  unit(cents: number, policy: Rule) {
    const currency = currencies[policy.country];
    return { currency, scale: scaleFor(currency), unitMinor: convert(cents, policy.markupBps, policy) };
  }
}

function eligible(policy: Rule) {
  const { country: code } = policy;
  if (policy.provider === "STRIPE") {
    return ["AE", "SA", "QA"].includes(code) && stripeCheckoutReady()
      ? policy.methods.filter(method => method === "CARD" || method === "APPLE_PAY") : [];
  }
  if (!tapConfiguration.safeParse(process.env).success) return [];
  const regional = { MADA: ["SA"], KNET: ["KW"], BENEFIT: ["BH"], OMANNET: ["OM"],
    TABBY: ["SA", "AE", "KW"], TAMARA: ["SA"], STC_PAY: ["SA"], APPLE_PAY: ["SA", "AE", "KW", "QA", "BH"] };
  return policy.methods.filter(method => method === "CARD" || regional[method].some(value => value === code));
}

export function checkoutReady() {
  return process.env.STRIPE_MODE !== "live" || (supplierWritesApproved() &&
    process.env.GULF_DISPATCH_ENABLED === "true" && process.env.GULF_TRACKING_ENABLED === "true");
}

@Injectable()
export class ShippingService {
  quotes(product: { _id: unknown; bgCostCents: number; bgHsCode?: string; bgVendorId: number;
    bgVariationId?: number; bgReturnable?: boolean; SKU?: string }, quantity: number, policy: Rule) {
    const enabled = eligible(policy);
    const configured = Boolean(checkoutReady() && process.env.PAYMENTS_ENABLED === "true" &&
      supplierCredentials() && /^\d{6,12}$/.test(product.bgHsCode ?? ""));
    return policy.lanes
      .filter(lane => !lane.ownLabel || process.env.GULF_CUSTOM_LABELS_ENABLED === "true")
      .map(lane => {
        const price = calculate(product.bgCostCents, quantity, policy, lane);
        const methods = enabled.filter(method => method !== "TABBY" || price.totalMinor >= 1000);
        const { ddpCoverageRef: _private, ...shipping } = lane;
        return {
          ...price, ...shipping, provider: policy.provider, methods, payable: configured && methods.length > 0,
          customsNote: policy.customsNote,
          key: digest([String(product._id), product.bgCostCents, product.bgVendorId, product.bgVariationId, product.SKU,
            product.bgHsCode, product.bgReturnable, quantity, policy, lane.methodId, methods]),
        };
      });
  }
}
