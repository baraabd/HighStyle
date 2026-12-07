"use strict";
const { signUnsubscribe } = require("./reminderTokens");
const Customer = require("../Model/customerModel");
const Cart = require("../Model/cartModel");
const Order = require("../Model/orderModel");

const CART_AGE_MS = 24 * 60 * 60 * 1000;
const COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
const LEASE_MS = 20 * 60 * 1000;

function eligibleForReminder(customer, cart, hasRecentOrder, now = Date.now()) {
  return customer?.cartReminderConsent === true &&
    typeof customer.email === "string" &&
    Array.isArray(cart?.products) && cart.products.length > 0 &&
    Number.isFinite(new Date(cart.updatedAt).getTime()) &&
    new Date(cart.updatedAt).getTime() <= now - CART_AGE_MS &&
    (!customer.cartReminderLastSentAt || new Date(customer.cartReminderLastSentAt).getTime() <= now - COOLDOWN_MS) &&
    hasRecentOrder !== true;
}
function configuredOrigins(env) {
  const origin = new URL(env.REMINDER_PUBLIC_ORIGIN || "");
  const storefront = new URL(env.FRONTEND_URL || "");
  if (origin.protocol !== "https:" || storefront.protocol !== "https:" || origin.origin !== origin.href.replace(/\/$/, "") ||
      storefront.origin !== storefront.href.replace(/\/$/, "") || origin.username || storefront.username) throw new Error("Exact HTTPS reminder origins are required");
  return { origin: origin.origin, storefront: storefront.origin };
}
async function dispatchCartReminders({ transporter, env = process.env, now = new Date(), limit = 20 } = {}) {
  if (env.CART_REMINDERS_ENABLED !== "true") return { enabled: false, sent: 0 };
  if (!transporter || typeof transporter.sendMail !== "function") throw new Error("Mail transport required for enabled reminders");
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) throw new Error("Invalid reminder batch limit");
  if (!env.SMTP_FROM || typeof env.REMINDER_UNSUBSCRIBE_SECRET !== "string" || env.REMINDER_UNSUBSCRIBE_SECRET.length < 32) throw new Error("Reminders require sender and a strong unsubscribe signing secret");
  const { origin, storefront } = configuredOrigins(env);
  const stamp = now.getTime();
  const cooldown = new Date(stamp - COOLDOWN_MS);
  const staleLease = new Date(stamp - LEASE_MS);
  const olderThan = new Date(stamp - CART_AGE_MS);
  let sent = 0;
  let examined = 0;
  const candidates = await Customer.find({ cartReminderConsent: true,
    $or: [{ cartReminderLastSentAt: { $exists: false } }, { cartReminderLastSentAt: { $lte: cooldown } }]
  }).select("_id email cartReminderConsent cartReminderLastSentAt").limit(Math.min(limit * 3, 100)).lean();
  for (const customer of candidates) {
    if (sent >= limit) break;
    examined++;
    // Never use staging SMTP to contact actual addresses even when manually enabled.
    if (env.APP_ENV !== "production" && !/@example\.invalid$/i.test(customer.email || "")) continue;
    const cart = await Cart.findOne({ userId: customer._id, updatedAt: { $lte: olderThan } }).lean();
    if (!cart?.products?.length) continue;
    const newerOrder = !!await Order.exists({ customer: customer._id, createdAt: { $gte: cart.updatedAt },
      $or: [{ paymentStatus: { $in: ["PAID", "PENDING", "PARTIALLY_REFUNDED", "REFUNDED"] } }, { inventoryStatus: "RESERVED" }] });
    if (!eligibleForReminder(customer, cart, newerOrder, stamp)) continue;
    // Atomic customer-specific lease prevents concurrent workers from claiming the same send.
    const claimed = await Customer.findOneAndUpdate({
      _id: customer._id, cartReminderConsent: true,
      $and: [
        { $or: [{ cartReminderLastSentAt: { $exists: false } }, { cartReminderLastSentAt: { $lte: cooldown } }] },
        { $or: [{ cartReminderClaimedAt: { $exists: false } }, { cartReminderClaimedAt: { $lte: staleLease } }] }
      ]
    }, { $set: { cartReminderClaimedAt: now } }, { new: true });
    if (!claimed) continue;
    try {
      const unsubscribe = new URL("/email-preferences/unsubscribe", origin);
      unsubscribe.searchParams.set("token", signUnsubscribe(customer._id, env.REMINDER_UNSUBSCRIBE_SECRET, stamp));
      const basket = new URL("/en/page/account/cart", storefront).href;
      await transporter.sendMail({
        from: env.SMTP_FROM, to: customer.email,
        subject: "HighStyle — your saved shopping bag",
        text: "You chose to receive a reminder about an unfinished bag. If you still need it, sign in at " + basket +
          "\nYou can stop these optional reminders at any time: " + unsubscribe.href,
        messageId: "<hs-bag-" + customer._id + "-" + Math.floor(stamp / COOLDOWN_MS) + "@highstyle.invalid>",
        headers: { "List-Unsubscribe": "<" + unsubscribe.href + ">", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }
      });
      await Customer.updateOne({ _id: customer._id, cartReminderClaimedAt: now },
        { $set: { cartReminderLastSentAt: now }, $unset: { cartReminderClaimedAt: 1 } });
      sent++;
    } catch (error) {
      await Customer.updateOne({ _id: customer._id, cartReminderClaimedAt: now }, { $unset: { cartReminderClaimedAt: 1 } });
      // Do not log recipient email or signed links.
      console.error("Cart reminder send failed", error.code || "DELIVERY_UNAVAILABLE");
    }
  }
  return { enabled: true, sent, examined };
}
module.exports = { CART_AGE_MS, COOLDOWN_MS, LEASE_MS, eligibleForReminder, configuredOrigins, dispatchCartReminders };
