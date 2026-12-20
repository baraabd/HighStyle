import Cart = require("../../Model/cartModel");
import CustomError = require("../../Utilities/CustomError");
import { type Identity, requireCustomer, requireOwnership, objectId } from "../../Security/access";
import { priceCart, quantity } from "../../Services/catalogPricing";

type CartLine = { cartId: string; productId: string };
type NewCart = { input: { userId: string; products: Parameters<typeof priceCart>[0] } };

async function savePriced(cart: InstanceType<typeof Cart>, lines: Parameters<typeof priceCart>[0]) {
  const priced = await priceCart(lines);
  cart.set("products", priced.products);
  cart.totalAmount = priced.totalAmount;
  try { await cart.save(); } catch (error) {
    if (error instanceof Error && error.name === "VersionError") throw new CustomError("Cart changed; refresh and retry", 409);
    throw error;
  }
  return cart;
}

async function changeLine({ cartId, productId }: CartLine, count: number, context: Identity) {
  quantity(count, true);
  const customerId = requireCustomer(context);
  const cart = await Cart.findById(objectId(cartId, "Cart"));
  if (!cart) throw new CustomError("Cart not found", 404);
  requireOwnership(cart.userId, customerId);
  const id = objectId(productId, "Cart line");
  const lines = cart.products.map(item => item.toObject());
  const index = lines.findIndex(item => String(item._id) === id);
  if (index < 0) throw new CustomError("Cart line not found", 404);
  if (count === 0) lines.splice(index, 1);
  else lines[index].quantity = count;
  return savePriced(cart, lines);
}

export = {
  Query: {
    getCart: async (_: unknown, { userId }: { userId: string }, context: Identity) => {
      requireCustomer(context, userId);
      return Cart.findOne({ userId });
    },
    getCarts: async () => Cart.find().limit(100),
  },
  Mutation: {
    createCart: async (_: unknown, { input }: NewCart, context: Identity) => {
      const userId = requireCustomer(context, input.userId);
      if (!Array.isArray(input.products) || !input.products.length) throw new CustomError("Cart products are required", 400);
      let cart;
      try {
        const guestExpiry = context.user?.isGuest ? { guestExpiresAt: new Date(Date.now() + 48 * 3600_000) } : {};
        cart = await Cart.findOneAndUpdate({ userId }, { $setOnInsert: { userId, products: [], totalAmount: 0, ...guestExpiry } }, { returnDocument: "after", upsert: true, runValidators: true });
      } catch (error) {
        if (!(error instanceof Error && "code" in error && error.code === 11000)) throw error;
        cart = await Cart.findOne({ userId });
      }
      if (!cart) throw new CustomError("Cart changed; refresh and retry", 409);
      return savePriced(cart, [...cart.products.map(item => item.toObject()), ...input.products]);
    },
    updateCart: (_: unknown, args: CartLine & { newQuantity: number }, context: Identity) => changeLine(args, args.newQuantity, context),
    deleteCart: (_: unknown, args: CartLine, context: Identity) => changeLine(args, 0, context),
  },
};
