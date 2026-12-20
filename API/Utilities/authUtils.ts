import jwt = require("jsonwebtoken");
import { z } from "zod";
import User = require("../Model/userModel");
import Customer = require("../Model/customerModel");

const id = z.string().regex(/^[a-f\d]{24}$/i);
const claims = z.object({
  exp: z.number(), authVersion: z.int().nonnegative().default(0),
  userId: id.optional(), customerId: id.optional(),
}).refine(value => Boolean(value.userId) !== Boolean(value.customerId));
const anonymous = { userId: null, user: null, principalType: null } as const;

export async function authenticateUser(token: unknown) {
  if (typeof token !== "string" || !token || !process.env.JWT_SECRET) return { ...anonymous };
  let identity: z.infer<typeof claims>;
  try {
    identity = claims.parse(jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] }));
  } catch {
    return { ...anonymous };
  }
  const user = identity.userId ? await User.findById(identity.userId) : await Customer.findById(identity.customerId);
  if (!user || identity.authVersion !== (user.authVersion ?? 0)) return { ...anonymous };
  if ("isGuest" in user && user.isGuest) {
    if (user.abandonedAt && user.abandonedAt.getTime() <= Date.now()) return { ...anonymous };
    const userId = String(user._id);
    return {
      userId, principalType: "customer" as const,
      user: { _id: user._id, id: userId, isGuest: true, email: user.guestEmail ?? "" },
    };
  }
  return { userId: String(user._id), user, principalType: identity.userId ? "staff" as const : "customer" as const };
}
