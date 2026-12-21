import { z } from "zod";
import { catalogCompany, CJ_COUNTRIES, cjId } from "./catalogPolicy";
import { countryCode } from "../shared/checkoutAddress.js";
import { cjDestinations, CJ_MAX_VARIANTS } from "../shared/cjCountries.js";
import { stripeCheckoutReady } from "../Services/stripeClient";
import CustomError = require("../Utilities/CustomError");

const supplierVid = cjId.max(50);
const warehouse = z.enum(CJ_COUNTRIES);
const sandboxDestination = z.enum(cjDestinations);

type SupplierLine = {
  productType: string; cjVid?: string; cjCountryCode?: string | null; cjCompanyId?: string;
};

export function requireCjPayment(company: unknown) {
  const configured = catalogCompany();
  if (!configured || String(company) !== String(configured) ||
      process.env.STRIPE_MODE !== "test" || process.env.LIVE_PAYMENTS_APPROVED !== "false" ||
      process.env.PAYMENTS_ENABLED !== "true" || !stripeCheckoutReady()) {
    throw new CustomError("CJ sandbox requires a configured Stripe test checkout", 503);
  }
}

// CJ has a single ship-from country per order. Do not silently drop local
// products, cross warehouses or charge a customer before checking the boundary.
export function cjCheckout(lines: SupplierLine[], destination: string, walletMinor: number) {
  const supplier = lines.find(line => line.cjVid || line.cjCompanyId || line.cjCountryCode);
  if (!supplier) return {};
  const { cjCountryCode, cjCompanyId } = supplier;
  requireCjPayment(cjCompanyId);
  if (walletMinor !== 0 || !sandboxDestination.safeParse(countryCode(destination)).success) {
    throw new CustomError("Choose a supported sandbox destination and pay by test card only", 400);
  }
  if (new Set(lines.map(line => line.cjVid)).size > CJ_MAX_VARIANTS) {
    throw new CustomError(`CJ supports at most ${CJ_MAX_VARIANTS} distinct variants per checkout`, 400);
  }
  if (!warehouse.safeParse(cjCountryCode).success || lines.some(line =>
    line.productType !== "PHYSICAL" || !supplierVid.safeParse(line.cjVid).success ||
    line.cjCompanyId !== cjCompanyId || line.cjCountryCode !== cjCountryCode)) {
    throw new CustomError("Check out CJ items separately, one warehouse at a time", 409);
  }
  return { cjCompanyId, paymentProvider: "STRIPE", checkoutLive: false } as const;
}
