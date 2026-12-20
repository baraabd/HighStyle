import type { Express, Request } from "express";
import { z } from "zod";
import Cart = require("../Model/cartModel");
import CustomError = require("../Utilities/CustomError");
import { type Identity, requireCustomer } from "../Security/access";
import { readBag, syncBag } from "../Services/cartSnapshot";
import { waitForCart } from "../Services/cartEvents";
import { addressSchema, createCheckout } from "../Services/checkout";

const id = z.string().regex(/^[a-f0-9]{24}$/);
const revision = z.int().nonnegative();
const change = z.strictObject({ lineId: id, quantity: z.int().min(0).max(99) });
const edits = z.strictObject({
  cartId: id, revision,
  changes: z.array(change).min(1).max(100).refine(rows => new Set(rows.map(row => row.lineId)).size === rows.length),
});
const checkout = z.strictObject({
  cartId: id, quoteKey: z.string().regex(/^[a-f0-9]{64}$/),
  locale: z.string().max(5), shippingAddress: addressSchema,
});

export function registerCartRoutes(app: Express, identity: (req: Request) => Promise<Identity>) {
  async function owner(req: Request) {
    const context = await identity(req);
    const expected = req.get("X-HighStyle-Customer");
    if (!expected || context.clientRealm !== "customer") throw new CustomError("Customer session required", 403);
    return { context, customerId: requireCustomer(context, expected) };
  }

  app.get("/storefront/cart/snapshot", async (req, res) => {
    const { customerId } = await owner(req);
    res.json(await readBag(customerId));
  });

  app.get("/storefront/cart/events", async (req, res) => {
    const { customerId } = await owner(req);
    const cart = await Cart.findOne({ userId: customerId }).select("_id __v").lean();
    if (!cart || String(cart._id) !== req.query.id || String(cart.__v) !== req.query.revision) {
      res.status(200).end();
      return;
    }
    if (!res.destroyed) waitForCart(String(cart._id), res);
  });

  app.post("/storefront/cart/sync", async (req, res) => {
    const { customerId } = await owner(req);
    const parsed = edits.safeParse(req.body);
    if (!parsed.success) throw new CustomError("Invalid cart changes", 400);
    await syncBag(customerId, parsed.data);
    res.status(204).end();
  });

  app.post("/storefront/cart/checkout", async (req, res) => {
    const { customerId, context } = await owner(req);
    const input = checkout.safeParse(req.body);
    if (!input.success) throw new CustomError("Invalid checkout details", 400);
    res.json(await createCheckout({ ...input.data, customerId }, context));
  });
}
