import type { ClientSession } from "mongoose";
import Cart = require("../Model/cartModel");
import CustomError = require("../Utilities/CustomError");
import { priceCart } from "./catalogPricing";

export async function savePriced(cart: InstanceType<typeof Cart>, lines: Parameters<typeof priceCart>[0], session?: ClientSession) {
  const priced = await priceCart(lines, { session });
  cart.set("products", priced.products);
  cart.totalAmount = priced.totalAmount;
  return persist(cart, session);
}

export async function persist(cart: InstanceType<typeof Cart>, session?: ClientSession) {
  try { await cart.save({ session }); } catch (error) {
    if (error instanceof Error && error.name === "VersionError") throw new CustomError("Cart changed; refresh and retry", 409);
    throw error;
  }
  return cart;
}
