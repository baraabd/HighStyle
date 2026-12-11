"use strict";
const CustomError = require("../Utilities/CustomError");
const COOKIES = Object.freeze({ staff: "hs_staff_token", customer: "hs_customer_token" });
const CLIENTS = Object.freeze({ admin: "staff", storefront: "customer" });

// A client label selects a session; only verified JWTs and live database records grant access.
function sessionSelection(req) {
  const client = req.headers?.["x-highstyle-client"];
  if (client !== undefined && (typeof client !== "string" || !Object.hasOwn(CLIENTS, client))) throw new CustomError("Invalid application identity", 400);
  const realm = client === undefined ? null : CLIENTS[client];
  const cookies = req.cookies || {};
  const bearer = /^Bearer (\S+)$/i.exec(req.headers?.authorization || "")?.[1];
  if (realm) return { realm, token: cookies[COOKIES[realm]] || bearer || cookies.token };
  if (bearer) return { realm: null, token: bearer };
  const present = Object.keys(COOKIES).filter(key => cookies[COOKIES[key]]);
  if (present.length === 1) return { realm: present[0], token: cookies[COOKIES[present[0]]] };
  // Cookies are not scoped to TCP ports. Never guess when both applications are signed in.
  return { realm: null, token: present.length > 1 ? undefined : cookies.token };
}
function sessionMatches(identity, realm) { return !realm || identity.principalType === realm; }
function logoutCookies(context = {}) {
  const realm = context.clientRealm || context.principalType;
  return [...(COOKIES[realm] ? [COOKIES[realm]] : []), "token", "UserDetails", "CustomerDetails"];
}
module.exports = { COOKIES, sessionSelection, sessionMatches, logoutCookies };
