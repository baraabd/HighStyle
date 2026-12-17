import { Injectable } from "@nestjs/common";
import { randomInt } from "node:crypto";
import { connection, Types, type ClientSession, type Model } from "mongoose";
import { PaymentService } from "./payment";
import { type Checkout, delivery, productId } from "./address";
import { BrandsGatewayClient } from "./catalog";
import { type CatalogRow, vendorIds } from "./catalog/products";
import { check, checkoutReady, digest, PricingService, ShippingService } from "./pricing";
import { TapProvider } from "./tap";

type Item = CatalogRow & { company: Types.ObjectId; bgRunId: Types.ObjectId; bgSyncAt: Date;
  reservedQuantity: number; status: string; description?: string };
type Run = { company: Types.ObjectId; status: string; updatedAt: Date };
type Identity = { userId: string; user: { email: string } };
export type SessionOrder = {
  _id: Types.ObjectId; customer: Types.ObjectId; amountMinor: number; currency: string;
  paymentStatus: string; inventoryStatus: string; paymentProvider: "STRIPE" | "TAP";
  checkoutEmail: string; recipientFirst: string; recipientLast: string; phone: string;
  checkoutSuccessUrl: string; checkoutKey: string; checkoutRequestKey: string;
  checkoutUrl?: string; checkoutSessionId?: string; checkoutExpiresAt: Date;
  checkoutCreateStartedAt?: Date; activeCartKey?: string; checkoutLive: boolean; tapAttempts?: number; tapRetryAt?: Date;
};
type Quote = ReturnType<ShippingService["quotes"]>[number];
type Sku = Item & { _id: Types.ObjectId };
const Product: Model<Item> = require("../Model/physicalProductModel");
const Run: Model<Run> = require("../Model/syncRunModel");
const Order: Model<SessionOrder> = require("../Model/orderModel");
const legacy: {
  checkoutUrls(locale: string): { success_url: string; cancel_url: string };
  RESERVATION_MINUTES: number;
} = require("../Services/checkout");
const stock: {
  availableQuantity(product: Item): number;
  reserveInventory(order: SessionOrder, session: ClientSession): Promise<void>;
} = require("../Services/inventory");
async function catalogFilter() {
  const company = process.env.GULF_COMPANY_ID;
  check(productId.safeParse(company).success, "Gulf catalog configuration unavailable", 503);
  const completed = await Run.findOne({ company, status: "SUCCEEDED" }).sort({ createdAt: -1 }).lean();
  check(completed && completed.updatedAt.getTime() > Date.now() - 45 * 60_000, "Refresh supplier inventory before shopping", 503);
  return { company, bgRunId: completed._id, bgVendorId: { $in: [...vendorIds()] }, status: "Available" };
}

function requestDigest(userId: string, input: Checkout) {
  const { requestKey: _key, ...details } = input;
  return digest([userId, details]);
}

function orderValues(input: Checkout, identity: Identity, sku: Sku, quote: Quote) {
  const { street, city, state, postalCode, country, quantity, requestKey } = input;
  const id = new Types.ObjectId();
  const urls = legacy.checkoutUrls(input.locale);
  const success = new URL(urls.success_url);
  success.searchParams.set("order_id", String(id));
  const cancel = new URL(urls.cancel_url);
  cancel.pathname = "/" + input.locale + "/gulf";
  cancel.searchParams.set("checkout_order", String(id));
  const now = new Date();
  const expires = new Date(Math.floor(now.getTime() / 1000) * 1000 + legacy.RESERVATION_MINUTES * 60_000);
  return {
    _id: id, checkoutKey: digest([identity.userId, requestKey]),
    checkoutRequestKey: requestDigest(identity.userId, input),
    activeCartKey: "gulf:" + identity.userId, customer: new Types.ObjectId(identity.userId),
    bgOrderId: randomInt(1, 2 ** 47), bgInvoice: "HS-" + String(id).toUpperCase(),
    bgProductId: sku.bgProductId, bgVariationId: sku.bgVariationId, bgVendorId: sku.bgVendorId,
    bgCostCents: sku.bgCostCents, bgHsCode: sku.bgHsCode, bgReturnable: sku.bgReturnable,
    products: [{ productId: sku._id, productType: "PHYSICAL", title: sku.title, quantity,
      size: sku.sizes[0], color: sku.colors[0], unitAmountMinor: quote.unitMinor, totalAmountMinor: quote.unitMinor * quantity }],
    recipientFirst: input.firstName, recipientLast: input.lastName, phone: input.phone, shortAddress: input.shortAddress,
    shippingAddress: { street, city, state, postalCode, country }, deliveryTerms: quote.terms,
    carrier: quote.carrier, bgMethodId: quote.methodId, bgShippingCents: quote.shippingCents, ownLabel: quote.ownLabel, shippingMinor: quote.shippingMinor,
    dutyMinor: quote.dutyMinor, taxMinor: quote.taxMinor, currency: quote.currency.toLowerCase(),
    amountMinor: quote.totalMinor, finalTotal: quote.totalMinor / quote.scale,
    checkoutLive: process.env.STRIPE_MODE === "live",
    paymentMethod: input.paymentMethod ?? undefined,
    dispatchStatus: "PENDING", dispatchAttempts: 0, dispatchAfter: now, paymentProvider: quote.provider,
    paymentStatus: "PENDING", orderStatus: "PENDING", inventoryStatus: "RESERVED", inventoryReservedAt: now,
    reservationExpiresAt: expires, reservationCheckAfter: new Date(now.getTime() + 60_000),
    checkoutExpiresAt: expires, checkoutEmail: identity.user.email, checkoutSuccessUrl: success.href, checkoutCancelUrl: cancel.href,
  };
}

async function reserve(values: ReturnType<typeof orderValues>, sku: Sku) {
  try {
    return await connection.transaction(async session => {
      const current = await Product.exists({ _id: sku._id, bgRunId: sku.bgRunId, bgCostCents: sku.bgCostCents,
        status: "Available" }).session(session);
      check(current, "Product changed, refresh your quote", 409);
      const [order] = await Order.create([values], { session });
      await stock.reserveInventory(order, session);
      return order;
    });
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === 11000)) throw error;
    const existing = await Order.findOne({ customer: values.customer, $or: [
      { checkoutKey: values.checkoutKey }, { activeCartKey: values.activeCartKey },
    ] });
    check(existing && existing.checkoutRequestKey === values.checkoutRequestKey, "Review your existing checkout", 409);
    return existing;
  }
}

@Injectable()
export class GulfCheckoutService {
  constructor(private readonly pricing: PricingService, private readonly shipping: ShippingService,
    private readonly supplier: BrandsGatewayClient, private readonly tap: TapProvider,
    private readonly payments: PaymentService) {}

  async catalog(destination: string, skip: number, limit: number) {
    const policy = this.pricing.policy(destination);
    const rows = await Product.find(await catalogFilter()).sort({ _id: 1 }).skip(skip).limit(limit).lean();
    return rows.map(row => ({
      id: String(row._id), title: row.title, description: row.description, images: row.images, SKU: row.SKU,
      sizes: row.sizes, colors: row.colors, availableQuantity: stock.availableQuantity(row),
      returnable: row.bgReturnable === true, ...this.pricing.unit(row.bgCostCents, policy),
    }));
  }

  private async item(id: string, quantity: number) {
    check(productId.safeParse(id).success && Number.isInteger(quantity) && quantity > 0 && quantity <= 99, "Invalid selection");
    const sku = await Product.findOne({ _id: id, ...await catalogFilter() }).lean();
    check(sku && stock.availableQuantity(sku) >= quantity, "Insufficient supplier inventory", 409);
    return sku;
  }

  async quotes(input: Pick<Checkout, "productId" | "quantity" | "country">) {
    return this.shipping.quotes(await this.item(input.productId, input.quantity), input.quantity, this.pricing.policy(input.country));
  }

  async start(value: unknown, identity: Identity) {
    const input = delivery(value);
    check(process.env.PAYMENTS_ENABLED === "true", "Payments disabled", 503);
    const { requestKey } = input;
    const existing = await Order.findOne({ checkoutKey: digest([identity.userId, requestKey]) });
    if (existing) {
      check(existing.checkoutRequestKey === requestDigest(identity.userId, input),
        "Checkout key was used for a different request", 409);
      return this.redirect(existing);
    }
    const sku = await this.item(input.productId, input.quantity);
    const policy = this.pricing.policy(input.country);
    const quote = this.shipping.quotes(sku, input.quantity, policy).find(row => row.key === input.quoteKey);
    check(quote?.payable, "Quote expired or payment method unavailable", 409);
    check(input.paymentMethod ? quote.methods.includes(input.paymentMethod) :
      quote.methods.some(method => method !== "TAMARA" && method !== "TABBY"), "Payment method unavailable", 409);
    this.payments.assertConfigured(quote.provider);
    try { await this.supplier.recheck(sku.bgProductId, sku.bgVariationId, input.quantity, sku.bgCostCents, sku); }
    catch { check(false, "Supplier stock or price could not be confirmed", 409); }
    const values = orderValues(input, identity, sku, quote);
    return this.redirect(await reserve(values, sku));
  }

  async reconcileTap(order: SessionOrder, cancel = false) {
    if (order.checkoutSessionId) return this.tap.reconcile(order);
    check(!cancel, "Awaiting payment reconciliation", 409);
    await this.linkTap(order);
  }

  private async linkTap(order: SessionOrder) {
    const now = new Date();
    const claim = await Order.findOneAndUpdate({
      _id: order._id, paymentProvider: "TAP", checkoutLive: false, checkoutSessionId: null,
      inventoryStatus: "RESERVED", paymentStatus: "PENDING", checkoutExpiresAt: { $gt: now },
      $or: [{ tapAttempts: null }, { tapAttempts: { $lt: 5 }, tapRetryAt: { $lte: now } }],
    }, {
      $min: { checkoutCreateStartedAt: now }, $inc: { tapAttempts: 1 },
      $set: { tapRetryAt: new Date(now.getTime() + 30_000) },
    }, { returnDocument: "after" });
    check(claim, "Awaiting payment reconciliation", 409);
    const charge = await this.payments.start(claim);
    const linked = await Order.updateOne({
      _id: order._id, checkoutSessionId: { $in: [null, charge.id] }, inventoryStatus: "RESERVED", paymentStatus: "PENDING",
    }, { $set: { checkoutSessionId: charge.id, checkoutUrl: charge.url } });
    if (linked.matchedCount) return charge.url;
    // A verified webhook may have committed the charge during the provider request.
    const paid = await Order.exists({ _id: order._id, checkoutSessionId: charge.id, paymentIntentId: charge.id, paymentStatus: "PAID" });
    check(paid, "Awaiting payment reconciliation", 409);
    return null;
  }

  private async redirect(order: SessionOrder) {
    const id = String(order._id);
    if (order.paymentStatus === "PAID") return { order: id, paymentIntentClientSecret: null };
    check(order.inventoryStatus === "RESERVED" && order.paymentStatus === "PENDING" && order.checkoutExpiresAt > new Date(),
      "Checkout already closed", 409);
    check(order.checkoutLive === (process.env.STRIPE_MODE === "live") && checkoutReady(), "Checkout is unavailable", 409);
    if (order.checkoutUrl) return { order: id, paymentIntentClientSecret: order.checkoutUrl };
    if (order.paymentProvider === "TAP") return { order: id, paymentIntentClientSecret: await this.linkTap(order) };
    const session = await this.payments.start(order);
    return { order: id, paymentIntentClientSecret: session.url };
  }
}
