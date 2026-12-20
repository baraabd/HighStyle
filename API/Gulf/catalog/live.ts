import Run = require("../../Model/syncRunModel");
import { productId } from "../address";
import { check } from "../pricing";
import { vendorIds } from "./products";

export async function catalogFilter() {
  const company = process.env.GULF_COMPANY_ID;
  check(productId.safeParse(company).success, "Gulf catalog configuration unavailable", 503);
  const completed = await Run.findOne({ company, status: "SUCCEEDED" }).select("updatedAt").sort({ createdAt: -1 }).lean();
  check(completed && completed.updatedAt.getTime() > Date.now() - 45 * 60_000, "Refresh supplier inventory before shopping", 503);
  return { company, bgRunId: completed._id, bgVendorId: { $in: [...vendorIds()] }, status: "Available" };
}
