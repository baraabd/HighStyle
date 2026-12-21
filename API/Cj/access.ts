import { companyId, objectId, requireCustomer, requirePlatformAdmin, type Identity } from "../Security/access";
import CustomError = require("../Utilities/CustomError");
import { catalogCompany } from "./catalogPolicy";

export function cjCompanyId() {
  const company = catalogCompany();
  if (!company) throw new CustomError("CJ sandbox is unavailable", 503);
  return company.toHexString();
}

export function requireCjAdmin(context: Identity) {
  requirePlatformAdmin(context);
  const scope = cjCompanyId();
  if (companyId(context) !== scope) throw new CustomError("Access denied", 403);
  return { companyId: scope, staffId: objectId(context.userId) };
}

export function requireCjCustomer(context: Identity) {
  const customer = requireCustomer(context);
  cjCompanyId();
  if (context.user?.isGuest) throw new CustomError("Registered customer required", 403);
  return customer;
}

// The API persists work even when the queue is offline. Only the worker needs Redis.
export function sandboxSettings(env = process.env) {
  if (env.CJ_ENABLED !== "true" || env.GULF_ENABLED === "true" || env.APP_ENV !== "development" || env.NODE_ENV !== "development" ||
    env.STRIPE_MODE !== "test" || env.LIVE_PAYMENTS_APPROVED !== "false" ||
    !/^mongodb:\/\/(?:127\.0\.0\.1|localhost):2701[78]\/highstyle_dev\?replicaSet=rs0$/.test(env.MONGODB_ATLAS ?? "") ||
    !/^[a-f0-9]{24}$/.test(env.CJ_COMPANY_ID ?? "") ||
    !env.CJ_API_KEY?.trim() || !env.CJ_OPEN_ID?.trim() ||
    !/^redis:\/\/(?:127\.0\.0\.1|localhost):\d{1,5}(?:\/\d{1,2})?$/.test(env.REDIS_URL ?? "") ||
    (env.PAYMENTS_ENABLED === "true" && (!/^[rs]k_test_[a-zA-Z0-9_-]+$/.test(env.STRIPE_SECRET_KEY ?? "") ||
      !/^whsec_[a-zA-Z0-9_-]+$/.test(env.STRIPE_WEBHOOK_SECRET ?? "")))) {
    throw new Error("CJ requires isolated local MongoDB and Redis, a company, CJ credentials and test-only payment settings");
  }
  return { redisUrl: env.REDIS_URL!, apiKey: env.CJ_API_KEY, companyId: env.CJ_COMPANY_ID! };
}
