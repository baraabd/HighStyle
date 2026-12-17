import Stripe from "stripe";
import CustomError = require("../Utilities/CustomError");
import { paymentPolicy } from "../Security/paymentPolicy";
let cachedKey: string | undefined;
let cached: Stripe | undefined;
function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new CustomError("Payment service is not configured", 503);
  const { mode } = paymentPolicy();
  if (!new RegExp(`^[sr]k_${mode}_`).test(key)) throw new CustomError("Payment key and STRIPE_MODE do not match", 503);
  if (!cached || key !== cachedKey) {
    cached = new Stripe(key, { maxNetworkRetries: 2, timeout: 15000 });
    cachedKey = key;
  }
  return cached;
}
export { getStripe };
