import jwt = require("jsonwebtoken");
import { cookieOptions } from "./http";
import type { IncomingHttpHeaders } from "node:http";
import type { Identity } from "./access";
import CustomError = require("../Utilities/CustomError");

export const COOKIES = Object.freeze({ staff: "hs_staff_token", customer: "hs_customer_token" });
type Realm = keyof typeof COOKIES;
type SessionRequest = { headers?: IncomingHttpHeaders; cookies?: Record<string, string | undefined> };

// A client label selects a session; only verified JWTs and live database records grant access.
export function sessionSelection(req: SessionRequest): { realm: Realm | null; token: string | undefined } {
  const client = req.headers?.["x-highstyle-client"];
  if (client !== undefined && client !== "admin" && client !== "storefront") throw new CustomError("Invalid application identity", 400);
  const realm = client === "admin" ? "staff" : client === "storefront" ? "customer" : null;
  const cookies = req.cookies || {};
  const bearer = /^Bearer (\S+)$/i.exec(req.headers?.authorization || "")?.[1];
  if (realm) return { realm, token: cookies[COOKIES[realm]] || bearer || cookies.token };
  if (bearer) return { realm: null, token: bearer };
  // Cookies are not scoped to TCP ports. Never guess when both applications are signed in.
  const staff = cookies[COOKIES.staff];
  const customer = cookies[COOKIES.customer];
  if (staff && customer) return { realm: null, token: undefined };
  if (staff) return { realm: "staff", token: staff };
  if (customer) return { realm: "customer", token: customer };
  return { realm: null, token: cookies.token };
}
export function sessionMatches(identity: Identity, realm: Realm | null) {
  return !realm || identity.principalType === realm;
}
export function logoutCookies(context: Identity = {}) {
  const realm = context.clientRealm || context.principalType;
  return [...(realm === "staff" || realm === "customer" ? [COOKIES[realm]] : []), "token", "UserDetails", "CustomerDetails"];
}

export type SessionWriter = { res: { cookie(name: string, value: string, options: ReturnType<typeof cookieOptions>): unknown } };

export function issueSession({ res }: SessionWriter, realm: Realm, account: { _id: unknown; authVersion?: number }, remember: boolean) {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new CustomError("Authentication unavailable", 503);
  const duration = remember ? 48 * 3600 : 2 * 3600;
  const key = realm === "staff" ? "userId" : "customerId";
  const token = jwt.sign({ [key]: account._id, authVersion: account.authVersion ?? 0 }, secret, { expiresIn: duration, algorithm: "HS256" });
  res.cookie(COOKIES[realm], token, cookieOptions(duration * 1000));
  return token;
}
