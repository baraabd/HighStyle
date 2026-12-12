"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { COOKIES, sessionSelection, sessionMatches, logoutCookies } = require("../Security/session");
const cookies = { [COOKIES.staff]: "staff", [COOKIES.customer]: "customer", token: "legacy" };
test("same-host applications select distinct cookies without trusting the client role", () => {
  assert.deepEqual(sessionSelection({ headers: { "x-highstyle-client": "admin" }, cookies }), { realm: "staff", token: "staff" });
  assert.deepEqual(sessionSelection({ headers: { "x-highstyle-client": "storefront" }, cookies }), { realm: "customer", token: "customer" });
  assert.equal(sessionMatches({ principalType: "customer" }, "staff"), false);
  assert.equal(sessionMatches({ principalType: "staff" }, "customer"), false);
});
test("ambiguous cookies are not guessed; bearer and legacy API clients remain explicit", () => {
  assert.equal(sessionSelection({ headers: {}, cookies }).token, undefined);
  assert.equal(sessionSelection({ headers: { authorization: "Bearer explicit" }, cookies }).token, "explicit");
  assert.equal(sessionSelection({ headers: {}, cookies: { token: "legacy" } }).token, "legacy");
  assert.equal(sessionSelection({ headers: {}, cookies: { [COOKIES.staff]: "staff" } }).realm, "staff");
  for (const value of ["administrator", ["admin"], "constructor", "__proto__"]) assert.throws(() => sessionSelection({ headers: { "x-highstyle-client": value } }), e => e.statusCode === 400);
});
test("signing out of one application never clears the other typed session", () => {
  assert.ok(logoutCookies({ clientRealm: "staff" }).includes(COOKIES.staff));
  assert.ok(!logoutCookies({ clientRealm: "staff" }).includes(COOKIES.customer));
  assert.ok(logoutCookies({ clientRealm: "customer" }).includes(COOKIES.customer));
  assert.ok(!logoutCookies({ clientRealm: "customer" }).includes(COOKIES.staff));
});
