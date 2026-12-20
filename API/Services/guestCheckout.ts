import { createHash, randomBytes } from "node:crypto";
import { connection, Types } from "mongoose";
import Customer = require("../Model/customerModel");
import Cart = require("../Model/cartModel");
import Order = require("../Model/orderModel");
import { type Identity, objectId, requireCustomer } from "../Security/access";
import { issueSession, type SessionWriter } from "../Security/session";
import CustomError = require("../Utilities/CustomError");
import sendEmail = require("../Utilities/sendEmail");
import { checkoutUrls } from "./checkout";

const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const invalidLink = () => new CustomError("Invalid or expired activation link", 400);
const emailTaken = () => new CustomError("This email is already registered. Sign in to your account.", 409);

type Context = Identity & SessionWriter;

export async function beginGuestCheckout(context: Context) {
  if (context.user) {
    requireCustomer(context);
    return context.user;
  }
  if (context.clientRealm === "staff") throw new CustomError("Storefront session required", 403);
  const id = new Types.ObjectId();
  // Preserve the unique customer index without claiming a real email address.
  // Guest records expire unless a checkout reserves stock for an audit record.
  const guest = await Customer.create({
    _id: id, isGuest: true, firstname: "Guest", lastname: "Shopper",
    email: "guest:" + id, password: "!disabled", abandonedAt: new Date(Date.now() + 48 * 3600_000),
  });
  issueSession(context, "customer", guest, true);
  return { id: String(id), isGuest: true, email: "" };
}

const paid = {
  paymentStatus: "PAID", disputedAt: { $exists: false },
  cancellationRequestedAt: { $exists: false }, orderStatus: { $ne: "CANCELED" },
} as const;

export async function requestGuestUpgrade(context: Identity, orderId: string, locale: string, send = sendEmail) {
  const customer = requireCustomer(context);
  if (!context.user?.isGuest) throw new CustomError("Guest session required", 403);
  const base = checkoutUrls(locale).success_url;
  const order = await Order.findOne({ _id: objectId(orderId, "Order"), customer, ...paid }).select("checkoutEmail").lean();
  if (!order?.checkoutEmail) throw new CustomError("Paid guest order not found", 404);

  const token = randomBytes(32).toString("hex");
  const claimDigest = digest(token);
  const now = Date.now();
  const result = await Customer.updateOne({
    _id: customer, isGuest: true, guestEmail: order.checkoutEmail,
    $or: [{ claimRequestedAt: { $exists: false } }, { claimRequestedAt: { $lte: new Date(now - 60_000) } }],
  }, { $set: { claimDigest, claimOrder: order._id, claimExpiresAt: new Date(now + 900_000), claimRequestedAt: new Date(now) } });
  if (!result.modifiedCount) throw new CustomError("Wait one minute before requesting another activation link", 429);

  // The fragment never enters HTTP access logs or referrer headers.
  const link = new URL("/" + locale + "/page/account/claim#" + token, base).href;
  const ar = locale === "ar";
  try {
    await send({
      to: order.checkoutEmail,
      subject: ar ? "تفعيل حساب HighStyle" : "Activate your HighStyle account",
      text: (ar
        ? "لتفعيل حسابك وحفظ طلبك، افتح هذا الرابط خلال ١٥ دقيقة. إذا لم تطلب التفعيل، تجاهل هذه الرسالة."
        : "To activate your account and keep your order, open this link within 15 minutes. If you did not request this, ignore this message.") + "\n" + link,
    });
  } catch {
    await Customer.updateOne({ _id: customer, claimDigest }, { $unset: clearClaim });
    throw new CustomError("Activation email could not be delivered", 503);
  }
  return true;
}

const clearClaim = { claimDigest: 1, claimOrder: 1, claimExpiresAt: 1, claimRequestedAt: 1 };

export async function claimGuestOrder(context: Context, token: string) {
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) throw invalidLink();
  if (context.clientRealm === "staff" || (context.user && !context.user.isGuest)) {
    throw new CustomError("Sign out before activating another account", 403);
  }
  if (!process.env.JWT_SECRET) throw new CustomError("Authentication unavailable", 503);
  const claimDigest = digest(token);
  const customer = await connection.transaction(async session => {
    const guest = await Customer.findOne({
      isGuest: true, claimDigest, claimExpiresAt: { $gt: new Date() },
    }).session(session);
    if (!guest?.guestEmail || !guest.claimOrder) throw invalidLink();
    if (context.userId && String(guest._id) !== context.userId) throw invalidLink();

    const order = await Order.findOne({
      _id: guest.claimOrder, customer: guest._id, checkoutEmail: guest.guestEmail, ...paid,
    }).session(session);
    if (!order) throw invalidLink();
    const existing = await Customer.exists({ email: guest.guestEmail }).collation({ locale: "en", strength: 2 }).session(session);
    if (existing) throw emailTaken();

    // Preserve payment metadata, transaction references and order ownership.
    // Consuming the digest and invalidating all old cookies is a single write.
    const account = await Customer.findOneAndUpdate({
      _id: guest._id, isGuest: true, claimDigest, claimExpiresAt: { $gt: new Date() },
    }, {
      $set: {
        email: guest.guestEmail, isGuest: false, firstname: order.recipientFirst || "HighStyle",
        lastname: order.recipientLast || "Customer",
      },
      $inc: { authVersion: 1 },
      $unset: { ...clearClaim, guestEmail: 1, abandonedAt: 1 },
    }, { session, returnDocument: "after", runValidators: true });
    if (!account) throw invalidLink();
    await Cart.updateOne({ userId: guest._id }, { $unset: { guestExpiresAt: 1 } }, { session });
    return account;
  }).catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === 11000) throw emailTaken();
    throw error;
  });
  issueSession(context, "customer", customer, true);
  return customer;
}
