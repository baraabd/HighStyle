import CustomError = require("../Utilities/CustomError");

export type Identity = {
  userId?: string | null;
  principalType?: string | null;
  clientRealm?: string | null;
  user?: {
    _id?: unknown;
    role?: string;
    isGuest?: boolean;
    email?: string;
    company?: unknown;
    permissions?: readonly unknown[];
  } | null;
};

export function refId(value: unknown): unknown {
  return value && typeof value === "object" && "_id" in value ? value._id : value;
}

/** Only identities resolved from a verified token and a live database record qualify. */
function requireIdentity(context: Identity | null | undefined) {
  if (!context?.userId || !context.user || !context.principalType) {
    throw new CustomError("Authentication required", 401);
  }
  if (String(context.user._id) !== String(context.userId)) {
    throw new CustomError("Invalid authentication context", 401);
  }
  return context.user;
}

function objectId(value: unknown, label = "Resource") {
  const id = value == null ? "" : String(value);
  if (!/^[a-f0-9]{24}$/i.test(id)) throw new CustomError(`${label} identifier is invalid`, 400);
  return id.toLowerCase();
}

function requireCustomer(context: Identity, requestedId: unknown = context?.userId) {
  requireIdentity(context);
  if (context.principalType !== "customer") throw new CustomError("Customer session required", 403);
  if (objectId(requestedId, "Customer") !== objectId(context.userId, "Customer")) {
    throw new CustomError("Access denied", 403);
  }
  return String(context.userId);
}

function requireStaff(context: Identity) {
  const user = requireIdentity(context);
  if (context.principalType !== "staff" || (user.role !== "Admin" && user.role !== "User")) {
    throw new CustomError("Staff access required", 403);
  }
  objectId(refId(user.company), "Company");
  return user;
}

export function companyId(context: Identity) {
  return objectId(refId(requireStaff(context).company), "Company");
}

function requireAdmin(context: Identity) {
  const user = requireStaff(context);
  if (user.role !== "Admin") throw new CustomError("Administrator access required", 403);
  return user;
}

function requirePlatformAdmin(context: Identity, configuredIds = process.env.PLATFORM_ADMIN_IDS || "") {
  requireAdmin(context);
  const allowed = configuredIds.split(",").map(id => id.trim().toLowerCase()).filter(Boolean);
  if (!allowed.includes(objectId(context.userId))) {
    throw new CustomError("Platform administrator access required", 403);
  }
}

function requireOwnership(ownerId: unknown, customerId: unknown) {
  if (!ownerId || objectId(ownerId) !== objectId(customerId)) throw new CustomError("Access denied", 403);
}

function requireCompany<T extends { company?: unknown }>(record: T | null, context: Identity): T {
  const user = requireStaff(context);
  if (!record || !record.company || String(refId(record.company)) !== String(refId(user.company))) {
    // Do not disclose whether a record exists in another tenant.
    throw new CustomError("Resource not found", 404);
  }
  return record;
}

function pagination(page = 1, limit = 10) {
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new CustomError("Invalid pagination: page >= 1 and limit between 1 and 100 are required", 400);
  }
  if (!Number.isSafeInteger((page - 1) * limit)) throw new CustomError("Page is too large", 400);
  return { page, limit, skip: (page - 1) * limit };
}

export { requireIdentity, objectId, requireCustomer, requireStaff, requireAdmin, requirePlatformAdmin, requireOwnership, requireCompany, pagination };
