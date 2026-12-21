import { z } from "zod";
import { cjCheckout, requireCjPayment } from "../Cj/paymentPolicy";
import { invoiceIssuer, purchaseSnapshot } from "../Utilities/purchaseFields";
import { digest } from "../Gulf/pricing";
import { getStripe } from "./stripeClient";
import mongoose = require("mongoose");
import CustomError = require("../Utilities/CustomError");
import { requireCustomer, requireOwnership, objectId, type Identity } from "../Security/access";
import { priceCart } from "./catalogPricing";
import Cart = require("../Model/cartModel");
import Order = require("../Model/orderModel");
import { reserveInventory } from "./inventory";
import { ensureCheckoutSession, type CheckoutClient } from "./checkoutSession";
import { bindGuestCheckout, checkoutEmail, guestRecipient } from "./checkoutEmail";
import { MINIMUM_CARD_MINOR, reserveWallet, walletRequest } from "./wallet";
import { isValidAddress, normalizeAddress } from "../shared/checkoutAddress.js";

const RESERVATION_MINUTES = 45;

function checkoutUrls(locale: string, base = process.env.FRONTEND_URL) {
  if (!["en", "ar", "sv", "es", "fr", "pt"].includes(locale)) throw new CustomError("Unsupported checkout language", 400);
  let url;
  try { url = new URL(base ?? ""); } catch (_) { throw new CustomError("Storefront URL is not configured", 503); }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || (process.env.NODE_ENV === "production" && url.protocol !== "https:")) throw new CustomError("Invalid storefront URL configuration", 503);
  return { success_url: new URL(`/${locale}/page/order-success`, url).href, cancel_url: new URL(`/${locale}/page/account/cart`, url).href };
}

type Urls = ReturnType<typeof checkoutUrls>;
type PricedItem = Awaited<ReturnType<typeof priceCart>>["products"][number];
export function checkoutLine(item: PricedItem) {
  return {
    ...(item.cjVid && { cjVid: item.cjVid, cjCountryCode: item.cjCountryCode, cjCompanyId: item.cjCompanyId }),
    ...purchaseSnapshot(item), productType: item.productType, productId: item.ProductID,
    quantity: item.quantity, title: item.title, color: item.color, size: item.size,
    unitAmountMinor: item.unitAmountMinor, totalAmountMinor: item.totalAmountMinor,
  };
}

export type CheckoutInput = {
  customerId?: unknown; cartId: unknown; shippingAddress: unknown; locale?: string | null;
  guestEmail?: string | null; walletMinor?: number | null; expectedTotalMinor?: number | null;
  recipientFirst?: string | null; recipientLast?: string | null;
};
const addressField = z.string().max(200).trim().min(1);
const addressSchema = z.object({
  street: addressField, city: addressField, state: addressField, postalCode: addressField, country: addressField,
  unit: z.string().max(24).nullish(),
});

function shippingAddress(input: unknown) {
  const result = addressSchema.safeParse(input);
  if (!result.success || !isValidAddress(result.data)) throw new CustomError("A complete shipping address is required", 400);
  return normalizeAddress(result.data);
}

export function reservationDetails(urls: Urls, id: mongoose.Types.ObjectId, now: Date, gulfLocale?: string) {
  const success = new URL(urls.success_url);
  success.searchParams.set("order_id", String(id));
  const cancel = new URL(urls.cancel_url);
  if (gulfLocale) cancel.pathname = "/" + gulfLocale + "/gulf";
  cancel.searchParams.set("checkout_order", String(id));
  const expires = new Date(Math.floor(now.getTime() / 1000) * 1000 + RESERVATION_MINUTES * 60_000);
  return {
    paymentStatus: "PENDING", orderStatus: "PENDING", inventoryStatus: "RESERVED", inventoryReservedAt: now,
    reservationExpiresAt: expires, reservationCheckAfter: new Date(now.getTime() + 60_000),
    checkoutExpiresAt: expires, checkoutSuccessUrl: success.href, checkoutCancelUrl: cancel.href,
  } as const;
}

async function createCheckout(args: CheckoutInput, context: Identity, stripeClient?: CheckoutClient) {
  const customerId = requireCustomer(context, args.customerId);
  if (process.env.PAYMENTS_ENABLED !== "true") throw new CustomError("Checkout is temporarily unavailable pending payment acceptance", 503);
  const address = shippingAddress(args.shippingAddress);
  const urls = checkoutUrls(args.locale || "en");
  const cartId = objectId(args.cartId, "Cart");
  // Reject missing/mismatched Stripe configuration before reserving stock.
  const stripe = stripeClient ?? getStripe();
  const guest = context.user?.isGuest === true;
  const email = checkoutEmail(context, args.guestEmail);
  const recipient = guestRecipient(guest, args.recipientFirst, args.recipientLast);
  const walletMinor = walletRequest(args.walletMinor, guest);
  const order = await reserveCheckout({
    customerId, cartId, email, recipient, address, urls, walletMinor, expectedTotalMinor: args.expectedTotalMinor,
  });
  if (order.checkoutUrl && order.checkoutExpiresAt && order.checkoutExpiresAt > new Date()) {
    return { order: String(order._id), paymentIntentClientSecret: order.checkoutUrl };
  }
  const checkout = await ensureCheckoutSession(order, stripe);
  if (checkout.status && checkout.status !== "open") throw new CustomError("This checkout is no longer open. Please refresh your orders and cart.", 409);
  return { order: String(order._id), paymentIntentClientSecret: checkout.url };
}

type Reservation = {
  customerId: string; cartId: string; email: string; recipient: ReturnType<typeof guestRecipient>; address: ReturnType<typeof shippingAddress>;
  urls: Urls; walletMinor: number; expectedTotalMinor?: number | null;
};
async function reserveCheckout({ customerId, cartId, email, recipient, address, urls, walletMinor, expectedTotalMinor }: Reservation) {
  const session = await mongoose.startSession();
  try {
    // Concurrent first requests can hit the unique activeCartKey before MongoDB
    // classifies the conflict as transient. Retry the whole transaction, never a line.
    for (let attempt = 0; ; attempt++) {
      try {
        return await session.withTransaction(async () => {
          const cart = await Cart.findById(cartId).session(session);
          if (!cart) throw new CustomError("Cart not found", 404);
          requireOwnership(cart.userId, customerId);
          const checkoutRequestKey = digest({
            customerId, cartId, version: cart.__v, address, urls, ...(recipient && { email, recipient }), ...(walletMinor && { walletMinor }),
          });
          const existing = await Order.findOne({ activeCartKey: cartId }).session(session);
          if (existing) {
            if (existing.inventoryStatus !== "RESERVED" || existing.paymentStatus !== "PENDING") throw new CustomError("Checkout is being reconciled. Please retry shortly.", 409);
            if (existing.checkoutRequestKey !== checkoutRequestKey) throw new CustomError("You have an unfinished checkout. Cancel it before changing the cart or delivery address.", 409);
            if (existing.cjCompanyId) requireCjPayment(existing.cjCompanyId);
            assertExpectedTotal(expectedTotalMinor, existing.amountMinor);
            return existing;
          }
          const priced = await priceCart(cart.products.map(item => item.toObject()), { session, includePurchaseFields: true });
          const supplier = cjCheckout(priced.products, address.country, walletMinor);
          assertExpectedTotal(expectedTotalMinor, priced.amountMinor);
          if (priced.amountMinor - walletMinor < MINIMUM_CARD_MINOR) throw new CustomError("Card balance must be at least USD 0.50", 400);
          const locked = await Cart.updateOne({ _id: cart._id, userId: customerId, __v: cart.__v }, { $inc: { checkoutRevision: 1 } }, { session });
          if (locked.modifiedCount !== 1) throw new CustomError("Cart changed; refresh and retry", 409);
          const id = new mongoose.Types.ObjectId();
          if (recipient) await bindGuestCheckout(customerId, email, session);
          await reserveWallet(customerId, walletMinor, session);
          const [order] = await Order.create([{
            _id: id, checkoutKey: `${checkoutRequestKey}:${id}`, checkoutRequestKey, activeCartKey: cartId,
            customer: customerId, cart: cart._id, cartVersion: cart.__v,
            ...supplier, invoiceIssuer: invoiceIssuer(),
            products: priced.products.map(checkoutLine),
            finalTotal: priced.totalAmount, amountMinor: priced.amountMinor, currency: "usd", shippingAddress: address,
            ...(walletMinor && { walletMinor, walletStatus: "HELD" as const }),
            checkoutEmail: email, ...recipient, ...reservationDetails(urls, id, new Date()),
          }], { session });
          await reserveInventory(order, session);
          return order;
        }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
      } catch (error) {
        if (!(error instanceof Error && "code" in error && error.code === 11000) || attempt === 2) throw error;
      }
    }
  } finally {
    await session.endSession();
  }
}

function assertExpectedTotal(expected: number | null | undefined, actual: number | null | undefined) {
  if (expected != null && expected !== actual) throw new CustomError("Cart price changed; review the new total", 409);
}

export { createCheckout, checkoutUrls, shippingAddress, RESERVATION_MINUTES };
