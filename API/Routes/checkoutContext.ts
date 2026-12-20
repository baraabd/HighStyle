import { Router, type Request } from "express";
import { z } from "zod";
import { phoneMatches, purchase, validDestination } from "../Gulf/address";
import { carrier, country } from "../Gulf/pricing";
import Order = require("../Model/orderModel");
import { objectId, requireCustomer, type Identity } from "../Security/access";
import { addressSchema } from "../Services/checkout";
import CustomError = require("../Utilities/CustomError");

const recipient = purchase.pick({
  firstName: true, lastName: true, phone: true, shortAddress: true, paymentMethod: true,
  street: true, city: true, state: true, postalCode: true, country: true,
});
const deliveryWindow = z.object({
  carrier, deliveryDaysMin: z.int().positive().max(60), deliveryDaysMax: z.int().positive().max(90),
}).refine(row => row.deliveryDaysMin <= row.deliveryDaysMax);

type Identify = (request: Request) => Promise<Identity>;

export function checkoutContext(identify: Identify) {
  const router = Router();
  async function owner(request: Request) {
    // Bind these reads to both the live session and the account that rendered the form.
    const expected = request.get("X-HighStyle-Customer");
    if (!expected || request.get("X-HighStyle-Client") !== "storefront") throw new CustomError("Customer context required", 403);
    return requireCustomer(await identify(request), expected);
  }

  router.get("/last", async (req, res) => {
    const customer = await owner(req);
    const market = country.optional().safeParse(req.query.country);
    if (!market.success) throw new CustomError("Invalid destination", 400);
    const region = market.data;
    if (region && process.env.GULF_ENABLED !== "true") return res.sendStatus(404);
    const scope = region
      ? { bgOrderId: { $exists: true }, "shippingAddress.country": region }
      : { bgOrderId: { $exists: false }, cart: { $exists: true } };
    const previous = await Order.findOne({ customer, paymentStatus: "PAID", orderStatus: { $ne: "CANCELED" }, ...scope })
      .sort({ createdAt: -1 }).select(region
        ? "shippingAddress recipientFirst recipientLast phone shortAddress paymentMethod"
        : "shippingAddress").lean();
    if (!previous) return res.json(null);
    const address = addressSchema.safeParse(previous.shippingAddress);
    if (!address.success) return res.json(null);
    if (!region) return res.json(address.data);
    const result = recipient.safeParse({
      ...address.data, firstName: previous.recipientFirst, lastName: previous.recipientLast, phone: previous.phone,
      shortAddress: previous.shortAddress, paymentMethod: previous.paymentMethod,
    });
    if (!result.success || result.data.country !== region || !phoneMatches(region, result.data.phone) ||
        !validDestination(region, result.data.postalCode, result.data.shortAddress)) return res.json(null);
    return res.json(result.data);
  });

  router.get("/window/:orderId", async (req, res) => {
    const customer = await owner(req);
    const order = await Order.findOne({
      _id: objectId(req.params.orderId, "Order"), customer, paymentStatus: "PAID",
    }).select("carrier deliveryDaysMin deliveryDaysMax sellerDays").lean();
    if (order?.sellerDays) return res.json({ sellerDays: order.sellerDays });
    // Never reconstruct a historical promise from a mutable live rate table.
    const estimate = deliveryWindow.safeParse(order);
    return res.json(estimate.success ? estimate.data : null);
  });
  return router;
}
