"use strict";
const { createHmac, timingSafeEqual } = require("node:crypto");

const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
function validCustomerId(id) { return /^[0-9a-f]{24}$/i.test(String(id || "")); }
function signature(value, secret) {
  if (typeof secret !== "string" || secret.length < 32) throw new Error("Strong REMINDER_UNSUBSCRIBE_SECRET is required");
  return createHmac("sha256", secret).update(value).digest("hex");
}
function signUnsubscribe(customerId, secret, now = Date.now()) {
  if (!validCustomerId(customerId) || !Number.isSafeInteger(now)) throw new TypeError("Invalid reminder unsubscribe identity");
  const payload = String(customerId).toLowerCase() + "." + Math.floor(now / 1000);
  return payload + "." + signature(payload, secret);
}
function verifyUnsubscribe(token, secret, now = Date.now()) {
  if (typeof token !== "string" || token.length > 200 || !Number.isSafeInteger(now)) return null;
  const match = /^([a-f0-9]{24})\.([0-9]{10})\.([a-f0-9]{64})$/.exec(token);
  if (!match) return null;
  const issued = Number(match[2]);
  const age = Math.floor(now / 1000) - issued;
  if (age < 0 || age > MAX_AGE_SECONDS) return null;
  const expected = Buffer.from(signature(match[1] + "." + match[2], secret), "hex");
  const provided = Buffer.from(match[3], "hex");
  return expected.length === provided.length && timingSafeEqual(expected, provided) ? match[1] : null;
}
module.exports = { MAX_AGE_SECONDS, signUnsubscribe, verifyUnsubscribe };
