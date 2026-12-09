"use strict";
const express = require("express");
const Permission = require("../Model/permissionModel");
const CustomError = require("../Utilities/CustomError");
const { authenticateUser } = require("../Utilities/authUtils");
const { requireIdentity, requireStaff, requireCustomer, objectId } = require("../Security/access");

// Read-only identity projection: MongoDB remains the account authority.
function projectIdentity(context, platformIds = process.env.PLATFORM_ADMIN_IDS || "") {
  const user = requireIdentity(context);
  const id = objectId(context.userId);
  let role = "CUSTOMER", companyId = null;
  if (context.principalType === "staff") {
    requireStaff(context);
    companyId = objectId(user.company?._id || user.company);
    const allowed = platformIds.split(",").map(x => x.trim().toLowerCase());
    role = user.role === "Admin" && allowed.includes(id) ? "ADMIN" : "PROVIDER";
  } else requireCustomer(context);
  return {
    subject: `${context.principalType}:${id}`,
    email: String(user.email).trim().toLowerCase(),
    displayName: [user.firstname || user.firstName, user.lastname || user.lastName].filter(Boolean).join(" ") || "HighStyle",
    companyId,
    role,
  };
}
const router = express.Router();
router.get("/integrations/maison/session", async (req, res, next) => {
  try {
    const bearer = /^Bearer (\S+)$/i.exec(req.headers.authorization || "")?.[1];
    const identity = await authenticateUser(req.cookies?.token || bearer);
    res.setHeader("Cache-Control", "no-store");
    const projection = projectIdentity(identity);
    if (projection.role === "PROVIDER") {
      const granted = await Permission.exists({ _id: { $in: (identity.user.permissions || []).map(p => p._id || p) }, module: "Products", name: "Add Products" });
      if (!granted) throw new CustomError("Merchant product permission required", 403);
    }
    res.json(projection);
  } catch (error) { next(error); }
});
module.exports = { maisonBridgeRouter: router, projectIdentity };
