import { z } from "zod";
import { CJ_COUNTRIES, CJ_MARKUP_LIMIT } from "../shared/cjCatalog.js";
export { CJ_COUNTRIES, type CjCountry } from "../shared/cjCatalog.js";

export const cjId = z.string().regex(/^[A-Za-z0-9_-]{1,200}$/);
export const cjCatalogRequest = z.strictObject({
  countryCode: z.enum(CJ_COUNTRIES),
  page: z.int().min(1).max(1000).default(1),
  size: z.int().min(1).max(25).default(10),
  keyword: z.string().trim().max(80).regex(/^[^\0-\x1f]*$/).default(""),
  trending: z.boolean().default(true),
  markupBps: z.int().min(0).max(CJ_MARKUP_LIMIT).default(3000),
});

export function catalogCompany() {
  const company = process.env.CJ_COMPANY_ID ?? "";
  if (process.env.CJ_ENABLED !== "true" || !/^[0-9a-f]{24}$/i.test(company)) return null;
  const { Types }: typeof import("mongoose") = require("mongoose");
  return new Types.ObjectId(company);
}

export function refreshIntervalMs() {
  const minutes = Number(process.env.CJ_REFRESH_MINUTES);
  return (Number.isSafeInteger(minutes) && minutes >= 1 && minutes <= 1440 ? minutes : 60) * 60_000;
}

// Apply the same restriction to search, PDP, cart and checkout. $and leaves
// the outer search $or intact. Merchant reads still show stale SKUs for review.
export function publishedCjScope() {
  const company = catalogCompany();
  const local = { cjVid: { $exists: false } };
  if (!company) return local;
  return { $and: [{ $or: [local, {
    company, cjVid: { $regex: /^[A-Za-z0-9_-]{1,50}$/ },
    cjCountryCode: { $in: [...CJ_COUNTRIES] },
    cjSyncedAt: { $gte: new Date(Date.now() - 2 * refreshIntervalMs()) },
  }] }] };
}
