import Cart = require("../../Model/cartModel");
import CustomError = require("../../Utilities/CustomError");
import { type Identity, requireCustomer, requireOwnership, objectId } from "../../Security/access";
import { MAX_CART_LINES, priceCart, quantity, watchSavedLines } from "../../Services/catalogPricing";

type CartDocument = InstanceType<typeof Cart>;
type CartLine = { cartId: string; productId: string };
type NewCart = { input: { userId: string; products: Parameters<typeof priceCart>[0] } };

async function persist(cart: CartDocument) {
  try { await cart.save(); } catch (error) {
    if (error instanceof Error && error.name === "VersionError") throw new CustomError("Cart changed; refresh and retry", 409);
    throw error;
  }
  return cart;
}

async function savePriced(cart: CartDocument, lines: Parameters<typeof priceCart>[0]) {
  const priced = await priceCart(lines);
  cart.set("products", priced.products);
  cart.totalAmount = priced.totalAmount;
  return persist(cart);
}

type Edit = number | "save" | "restore" | "dismiss";

async function changeLine({ cartId, productId }: CartLine, edit: Edit, context: Identity) {
  if (typeof edit === "number") quantity(edit, true);
  const customerId = requireCustomer(context);
  const cart = await Cart.findById(objectId(cartId, "Cart"));
  if (!cart) throw new CustomError("Cart not found", 404);
  requireOwnership(cart.userId, customerId);
  const id = objectId(productId, "Cart line");
  const active = cart.products.map(item => item.toObject());
  const fromSaved = edit === "restore" || edit === "dismiss";
  const source = fromSaved ? cart.savedProducts : active;
  const index = source.findIndex(item => String(item._id) === id);
  if (index < 0) throw new CustomError("Cart line not found", 404);

  if (fromSaved) {
    const [saved] = cart.savedProducts.splice(index, 1);
    if (edit === "dismiss") return persist(cart);
    // Reprice and check the entire active cart before persisting either list.
    active.push(saved.toObject());
  } else if (edit === "save") {
    if (cart.savedProducts.length >= MAX_CART_LINES) throw new CustomError("Saved list is full", 409);
    cart.savedProducts.push(active.splice(index, 1)[0]);
  } else if (edit === 0) active.splice(index, 1);
  else active[index].quantity = edit;
  return savePriced(cart, active);
}

export = {
  Cart: {
    savedProducts: (cart: CartDocument, _: unknown, context: Identity) => {
      requireCustomer(context, cart.userId);
      return watchSavedLines(cart.savedProducts.map(item => item.toObject()), cart.products);
    },
  },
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
    saveCartItem: (_: unknown, args: CartLine, context: Identity) => changeLine(args, "save", context),
    restoreCartItem: (_: unknown, args: CartLine, context: Identity) => changeLine(args, "restore", context),
    deleteSavedItem: (_: unknown, args: CartLine, context: Identity) => changeLine(args, "dismiss", context),
  },
};
