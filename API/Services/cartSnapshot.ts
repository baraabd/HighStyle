import Cart = require("../Model/cartModel");
import CustomError = require("../Utilities/CustomError");
import { priceCart } from "./catalogPricing";
import { quoteCart } from "./cartOffers";
import type { BagDraft, BagSnapshot } from "../shared/cartExperience.js";

export async function savePriced(cart: InstanceType<typeof Cart>, lines: Parameters<typeof priceCart>[0]) {
  const priced = await priceCart(lines);
  cart.set("products", priced.products);
  cart.totalAmount = priced.totalAmount;
  try { await cart.save(); } catch (error) {
    if (error instanceof Error && error.name === "VersionError") throw new CustomError("Cart changed; refresh and retry", 409);
    throw error;
  }
  return cart;
}

export async function readBag(customerId: string): Promise<BagSnapshot | null> {
  const cart = await Cart.findOne({ userId: customerId });
  if (!cart) return null;
  const id = String(cart._id);
  const revision = cart.__v;
  const lines = cart.products.map(item => item.toObject());
  let priced;
  try {
    priced = await priceCart(lines);
  } catch (error) {
    // When stock changes, keep the affected lines removable but do not quote them.
    if (!(error instanceof CustomError) || ![400, 409].includes(error.statusCode)) throw error;
    return {
      id, revision, offer: null, quoteKey: null, totalAmount: cart.totalAmount,
      products: lines.map(item => ({
        _id: String(item._id), ProductID: String(item.ProductID), price: item.price,
        title: item.title, totalAmount: item.totalAmount, quantity: item.quantity,
        color: item.color ?? null, size: item.size ?? null, image: item.image ?? null, fulfillmentGroup: null,
      })),
    };
  }
  return {
    id, revision, arrivals: priced.arrivals, totalAmount: priced.totalAmount,
    ...await quoteCart(priced, customerId, id, revision),
    products: priced.products.map((item, index) => ({
      _id: String(lines[index]._id), ProductID: item.ProductID, price: item.price, quantity: item.quantity,
      totalAmount: item.totalAmount, title: item.title, image: item.image, size: item.size, color: item.color,
      fulfillmentGroup: item.fulfillmentGroup,
    })),
  };
}

export async function syncBag(customerId: string, draft: BagDraft) {
  const cart = await Cart.findOne({ _id: draft.cartId, userId: customerId });
  if (!cart) throw new CustomError("Cart no longer available", 409);
  const edits = new Map(draft.changes.map(change => [change.lineId, change.quantity]));
  const lines = cart.products.map(item => item.toObject());
  const current = new Map(lines.map(item => [String(item._id), item.quantity]));
  // Retrying an acknowledged change after a lost response must never add it twice.
  if (draft.changes.every(item => (current.get(item.lineId) ?? 0) === item.quantity)) return;
  if (cart.__v !== draft.revision || draft.changes.some(item => !current.has(item.lineId))) {
    throw new CustomError("Cart changed on another device", 409);
  }
  const next = lines.flatMap(item => {
    const quantity = edits.get(String(item._id)) ?? item.quantity;
    return quantity > 0 ? [{ ...item, quantity }] : [];
  });
  await savePriced(cart, next);
}
