import { Router, type Request } from "express";
import { z } from "zod";
import { requireCustomer, type Identity } from "../Security/access";
import { acknowledge, preferences, purchases, suggestions, updateWarranty } from "../Services/customerAccount";
import CustomError = require("../Utilities/CustomError");

const id = z.string().regex(/^[0-9a-f]{24}$/i);
const pagination = z.strictObject({ before: id.optional(), order: id.optional() })
  .refine(value => !value.before || !value.order);
const setting = z.strictObject({
  key: z.enum(["recommendations", "personalizedAds", "deliveryUpdates"]), value: z.boolean(),
});
const receipt = z.strictObject({ orderId: id });
const warranty = receipt.extend({ lineId: id, date: z.iso.date().nullable() });

function checked<T>(rule: z.ZodType<T>, input: unknown): T {
  const result = rule.safeParse(input);
  if (!result.success) throw new CustomError("Invalid account request", 400);
  return result.data;
}

export function accountRoutes(identity: (request: Request) => Promise<Identity>) {
  const router = Router();
  async function owner(request: Request) {
    if (request.get("X-HighStyle-Client") !== "storefront") throw new CustomError("Storefront required", 403);
    return requireCustomer(await identity(request), checked(id, request.params.customerId));
  }
  router.get("/:customerId/preferences", async (req, res) => {
    res.json(await preferences(await owner(req)));
  });
  router.patch("/:customerId/preferences", async (req, res) => {
    res.json(await preferences(await owner(req), checked(setting, req.body)));
  });
  router.get("/:customerId/suggestions", async (req, res) => {
    res.json(await suggestions(await owner(req)));
  });
  router.get("/:customerId/purchases", async (req, res) => {
    const customer = await owner(req);
    const { order, before } = checked(pagination, req.query);
    res.json(await purchases(customer, order, before));
  });
  router.post("/:customerId/received", async (req, res) => {
    await acknowledge(await owner(req), checked(receipt, req.body).orderId);
    res.sendStatus(204);
  });
  router.patch("/:customerId/warranty", async (req, res) => {
    const customer = await owner(req);
    const { orderId, lineId, date } = checked(warranty, req.body);
    await updateWarranty(customer, orderId, lineId, date);
    res.sendStatus(204);
  });
  return router;
}
