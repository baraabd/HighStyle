"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { signUnsubscribe, verifyUnsubscribe, MAX_AGE_SECONDS } = require("../Services/reminderTokens");
const { eligibleForReminder, configuredOrigins, dispatchCartReminders, CART_AGE_MS, COOLDOWN_MS } = require("../Services/cartReminders");
const id = "a".repeat(24), secret = "1".repeat(64), now = Date.UTC(2026, 11, 7, 12);

test("unsubscribe tokens are authenticated, expiring and cannot be forged", () => {
  const token = signUnsubscribe(id, secret, now);
  assert.equal(verifyUnsubscribe(token, secret, now), id);
  assert.equal(verifyUnsubscribe(token, secret, now + MAX_AGE_SECONDS * 1000), id);
  assert.equal(verifyUnsubscribe(token, secret, now + (MAX_AGE_SECONDS + 1) * 1000), null);
  assert.equal(verifyUnsubscribe(token, secret, now - 1000), null);
  assert.equal(verifyUnsubscribe(token.slice(0, -2) + "ab", secret, now), null);
  assert.equal(verifyUnsubscribe(token, "2".repeat(64), now), null);
  assert.equal(verifyUnsubscribe("bad", secret, now), null);
  assert.throws(() => signUnsubscribe("not-id", secret), /Invalid/);
});

test("reminders require explicit consent, stale cart, no order and weekly cooldown", () => {
  const customer = { email: "fixture@example.invalid", cartReminderConsent: true };
  const cart = { updatedAt: new Date(now - CART_AGE_MS - 1000), products: [{ quantity: 1 }] };
  assert.equal(eligibleForReminder(customer, cart, false, now), true);
  assert.equal(eligibleForReminder({ ...customer, cartReminderConsent: false }, cart, false, now), false);
  assert.equal(eligibleForReminder(customer, { ...cart, updatedAt: new Date(now - 1000) }, false, now), false);
  assert.equal(eligibleForReminder(customer, { ...cart, products: [] }, false, now), false);
  assert.equal(eligibleForReminder(customer, cart, true, now), false);
  assert.equal(eligibleForReminder({ ...customer, cartReminderLastSentAt: new Date(now - COOLDOWN_MS + 1000) }, cart, false, now), false);
});

test("disabled-by-default dispatcher never touches customer records or sends email", async () => {
  const output = await dispatchCartReminders({ env: {}, transporter: { sendMail() { throw new Error("must not send"); } } });
  assert.deepEqual(output, { enabled: false, sent: 0 });
});

test("reminders require exact HTTPS public origins", () => {
  assert.deepEqual(configuredOrigins({ REMINDER_PUBLIC_ORIGIN: "https://api.example.test", FRONTEND_URL: "https://shop.example.test" }), { origin: "https://api.example.test", storefront: "https://shop.example.test" });
  assert.throws(() => configuredOrigins({ REMINDER_PUBLIC_ORIGIN: "http://api.example.test", FRONTEND_URL: "https://shop.example.test" }));
  assert.throws(() => configuredOrigins({ REMINDER_PUBLIC_ORIGIN: "https://api.example.test/hijack", FRONTEND_URL: "https://shop.example.test" }));
});
