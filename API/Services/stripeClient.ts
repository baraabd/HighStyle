import Stripe from "stripe";
import CustomError = require("../Utilities/CustomError");
import { paymentPolicy } from "../Security/paymentPolicy";
let cachedKey: string | undefined;
let cached: Stripe | undefined;
function stripeKey() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new CustomError("Payment service is not configured", 503);
  const { mode } = paymentPolicy();
  if (!new RegExp(`^[sr]k_${mode}_[A-Za-z0-9_-]+$`).test(key)) throw new CustomError("Payment key and STRIPE_MODE do not match", 503);
  return key;
}

export function stripeCheckoutReady() {
  try {
    stripeKey();
    return /^whsec_[A-Za-z0-9_-]+$/.test(process.env.STRIPE_WEBHOOK_SECRET ?? "");
  } catch (error) {
    if (error instanceof CustomError) return false;
    throw error;
  }
}

function getStripe() {
  const key = stripeKey();
  if (!cached || key !== cachedKey) {
    cached = new Stripe(key, { maxNetworkRetries: 2, timeout: 15000 });
    cachedKey = key;
  }
  return cached;
}
export { getStripe };
