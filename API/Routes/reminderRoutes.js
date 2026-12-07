"use strict";
const express = require("express");
const Customer = require("../Model/customerModel");
const { verifyUnsubscribe } = require("../Services/reminderTokens");
const router = express.Router();
const pathname = "/email-preferences/unsubscribe";
const page = body => '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Email preferences | HighStyle</title></head><body style="font:16px/1.6 system-ui,sans-serif;max-width:38rem;margin:10vh auto;padding:24px;color:#10232b"><h1>Email reminders</h1>' + body + '</body></html>';
const secure = res => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("Content-Security-Policy", "default-src 'none'; form-action 'self'; style-src 'unsafe-inline'");
};
function identity(token) {
  const secret = process.env.REMINDER_UNSUBSCRIBE_SECRET;
  if (!secret) return null;
  try { return verifyUnsubscribe(token, secret); } catch { return null; }
}
// GET is read-only so link scanners cannot unsubscribe a customer accidentally.
router.get(pathname, (req, res) => {
  secure(res);
  const token = typeof req.query.token === "string" ? req.query.token : "";
  if (!identity(token)) return res.status(400).send(page("<p>This link is invalid or has expired.</p>"));
  return res.type("html").send(page('<p>Stop future basket reminder emails?</p><form method="post" action="' +
    pathname + '"><input type="hidden" name="token" value="' + token + '"><button type="submit">Stop reminders</button></form>'));
});
router.post(pathname, async (req, res, next) => {
  secure(res);
  try {
    const token = typeof req.body?.token === "string" ? req.body.token : req.query.token;
    const customer = identity(token);
    if (!customer) return res.status(400).send(page("<p>This link is invalid or has expired.</p>"));
    await Customer.updateOne({ _id: customer }, { $set: { cartReminderConsent: false, consentUpdatedAt: new Date() } });
    return res.type("html").send(page("<p>Your basket reminders are turned off.</p>"));
  } catch (error) { next(error); }
});
module.exports = router;
