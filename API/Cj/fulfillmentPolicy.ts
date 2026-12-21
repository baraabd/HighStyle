import { z } from "zod";
import { countryCode } from "../shared/checkoutAddress.js";
import { MAX_CART_LINES } from "../Services/catalogPricing";
import { CJ_MAX_VARIANTS, cjDestinations, cjSandboxAddress } from "../shared/cjCountries.js";
import { CJ_COUNTRIES, cjId } from "./catalogPolicy";
import { CjApiError } from "./client";
import type { CjOrderInput, CjDetail } from "./orders";
import type { SupplierStage } from "./fulfillmentLedger";

const lines = z.array(z.object({
  cjVid: cjId.max(50), cjCountryCode: z.enum(CJ_COUNTRIES), cjCompanyId: z.string().regex(/^[0-9a-f]{24}$/),
  productType: z.literal("PHYSICAL"), quantity: z.int().positive().max(99),
})).min(1).max(MAX_CART_LINES);

export function sandboxOrder(orderId: string, company: string, country: string, products: unknown): CjOrderInput {
  const snapshot = lines.safeParse(products);
  const destination = z.enum(cjDestinations).safeParse(countryCode(country));
  if (!snapshot.success || !destination.success || !/^[a-f0-9]{24}$/.test(orderId)) {
    throw new CjApiError("Invalid CJ order snapshot", 409);
  }
  const address = cjSandboxAddress(destination.data);
  const fromCountryCode = snapshot.data[0].cjCountryCode;
  const quantities = new Map<string, number>();
  for (const line of snapshot.data) {
    if (line.cjCompanyId !== company || line.cjCountryCode !== fromCountryCode) {
      throw new CjApiError("Inconsistent CJ warehouse or merchant", 409);
    }
    quantities.set(line.cjVid, (quantities.get(line.cjVid) ?? 0) + line.quantity);
  }
  // Repeated adds are separate cart lines. CJ counts entries after aggregation.
  if (quantities.size > CJ_MAX_VARIANTS) throw new CjApiError("Too many distinct CJ variants", 409);
  return {
    orderNumber: "HS-" + orderId, fromCountryCode,
    shippingCountryCode: address.country, shippingCountry: address.countryName, shippingProvince: address.state,
    shippingCity: address.city, shippingZip: address.postalCode,
    shippingAddress: address.street, shippingCustomerName: "HighStyle Sandbox",
    shippingPhone: "+12025550123",
    products: Array.from(quantities, ([vid, quantity]) => ({ vid, quantity })),
  };
}

// CJ 1.7 reports both 300 and 400 as UNSHIPPED. Tracking alone never
// means that a shipment has left the warehouse.
export function supplierStage(detail: Pick<CjDetail, "orderStatus" | "subStatus">): SupplierStage {
  switch (detail.orderStatus) {
    case "CREATED": case "IN_CART": case "UNPAID": return "UNPAID";
    case "UNSHIPPED":
      if (detail.subStatus === "PENDING" || detail.subStatus === "PROCESSING") return detail.subStatus;
      break;
    case "PENDING": case "PROCESSING": case "SHIPPED": case "DELIVERED": case "CLOSED":
      return detail.orderStatus;
  }
  throw new CjApiError("Unrecognized CJ sandbox stage", 409);
}

const targets = { PENDING: 400, PROCESSING: 500, SHIPPED: 600, DELIVERED: 700 } as const;

export function nextStep(stage: SupplierStage) {
  if (stage === "CLOSED" || stage === "UNPAID") throw new CjApiError("No next CJ sandbox stage", 409);
  return targets[stage];
}
