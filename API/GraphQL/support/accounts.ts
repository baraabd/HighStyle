import Permission = require("../../Model/permissionModel");
import CustomError = require("../../Utilities/CustomError");
import { upload } from "../../Utilities/upload";
import { objectId } from "../../Security/access";

export async function accountPermissions(values: readonly string[], label: "User" | "Vendor") {
  const ids = [...new Set(values.map(id => objectId(id, "Permission")))];
  if (ids.length !== values.length) throw new CustomError("Duplicate permissions", 400);
  const [total, found] = await Promise.all([
    Permission.countDocuments(), Permission.countDocuments({ _id: { $in: ids } }),
  ]);
  if (found !== ids.length) throw new CustomError("Unknown permission", 400);
  if (ids.length === total) throw new CustomError(`${label} can not add all permissions`, 403);
  return ids;
}

export function accountImage(file: unknown, company: string, folder: "users" | "vendors") {
  if (Buffer.isBuffer(file)) throw new CustomError("An image upload is required", 400);
  return upload(file, `${company.replace(/\s+/g, "")}/${folder}`);
}
