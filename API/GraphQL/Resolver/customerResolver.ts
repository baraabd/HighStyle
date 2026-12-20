import { validatePassword } from "../../Security/http";
import Customer = require("../../Model/customerModel");
import { issueSession, type SessionWriter } from "../../Security/session";
import { type Identity, requireCustomer } from "../../Security/access";
import CustomError = require("../../Utilities/CustomError");
import bcrypt = require("bcryptjs");
import crypto = require("node:crypto");
import sendEmail = require("../../Utilities/sendEmail");
import { checkoutUrls } from "../../Services/checkout";
import { beginGuestCheckout, claimGuestOrder, requestGuestUpgrade } from "../../Services/guestCheckout";
const resetMessage = { message: "If this account exists, password reset instructions will be sent." };

function emailAddress(value: unknown) {
  if (typeof value !== "string" || value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) throw new CustomError("A valid email address is required", 400);
  return value.trim();
}
function customerName(value: unknown) {
  if (typeof value !== "string" || !value.trim() || value.length > 100) throw new CustomError("A valid name is required", 400);
  return value.trim();
}
type Registration = { input: { firstname: string; lastname: string; email: string }; password: string };
const customerResolver = {
  Query: { currentCustomer: (_: unknown, _args: unknown, context: Identity) => { requireCustomer(context); return context.user; } },
  Mutation: {
    beginGuestCheckout: (_: unknown, _args: unknown, context: Identity & SessionWriter) => beginGuestCheckout(context),
    requestGuestUpgrade: (_: unknown, args: { orderId: string; locale: string }, context: Identity) =>
      requestGuestUpgrade(context, args.orderId, args.locale),
    claimGuestOrder: (_: unknown, { token }: { token: string }, context: Identity & SessionWriter) => claimGuestOrder(context, token),
    loginCustomer: async (_: unknown, { email, password }: { email: string; password: string }, context: SessionWriter) => {
      const customer = await Customer.findOne({ email: emailAddress(email), isGuest: { $ne: true } });
      if (!customer || typeof password !== "string" || !(await bcrypt.compare(password, customer.password))) throw new CustomError("Invalid credentials", 401);
      const token = issueSession(context, "customer", customer, true);
      return { customer, token };
    },
    createCustomer: async (_: unknown, { input, password }: Registration) => {
      validatePassword(password);
      const data = { firstname: customerName(input.firstname), lastname: customerName(input.lastname), email: emailAddress(input.email) };
      if (await Customer.exists({ email: data.email })) throw new CustomError("Registration could not be completed for this email", 400);
      try {
        const customer = await Customer.create({ ...data, password: await bcrypt.hash(password, 10) });
        return { id: customer._id, ...data };
      } catch (error) {
        if (error instanceof Error && "code" in error && error.code === 11000) throw new CustomError("Registration could not be completed for this email", 400);
        throw error;
      }
    },
    forgetPassword: async (_: unknown, { email }: { email: string }) => {
      const customer = await Customer.findOne({ email: emailAddress(email), isGuest: { $ne: true } });
      if (!customer) return resetMessage;
      const token = crypto.randomBytes(32).toString("hex");
      const digest = crypto.createHash("sha256").update(token).digest("hex");
      // Reuse the validated configured origin, never a request-supplied redirect.
      const resetUrl = new URL(`/en/page/account/password-reset/${token}`, checkoutUrls("en").success_url).href;
      await Customer.updateOne({ _id: customer._id }, { $set: { resetPasswordToken: digest, resetPasswordExpire: new Date(Date.now() + 15 * 60 * 1000) } });
      try {
        await sendEmail({ to: customer.email, subject: "Password Reset", text: `Use this link to reset your password: ${resetUrl}` });
      } catch (_) {
        // Do not clear a newer concurrent reset request or expose account existence.
        await Customer.updateOne({ _id: customer._id, resetPasswordToken: digest }, { $unset: { resetPasswordToken: 1, resetPasswordExpire: 1 } });
        console.error("Password reset delivery failed");
      }
      return resetMessage;
    },
    resetPassword: async (_: unknown, { token, newPassword }: { token: string; newPassword: string }) => {
      validatePassword(newPassword);
      if (typeof token !== "string" || !/^[a-f0-9]{64}$/i.test(token)) throw new CustomError("Invalid or expired password reset token", 400);
      const digest = crypto.createHash("sha256").update(token).digest("hex");
      const password = await bcrypt.hash(newPassword, 10);
      // Consume exactly once and revoke existing tokens in the same atomic write.
      const customer = await Customer.findOneAndUpdate({ isGuest: { $ne: true }, resetPasswordToken: digest, resetPasswordExpire: { $gt: new Date() } }, {
        $set: { password }, $unset: { resetPasswordToken: 1, resetPasswordExpire: 1 }, $inc: { authVersion: 1 },
      }, { returnDocument: "after", runValidators: true });
      if (!customer) throw new CustomError("Invalid or expired password reset token", 400);
      return { message: "Password reset successfully" };
    },
  },
};
export = customerResolver;
