import { z } from "zod";
import type { ClientSession } from "mongoose";
import type { Identity } from "../Security/access";
import Customer = require("../Model/customerModel");
import CustomError = require("../Utilities/CustomError");

const address = z.string().max(254).trim().toLowerCase().pipe(z.email());
const name = z.string().max(60).trim().regex(/^[\p{L}\p{M}][\p{L}\p{M} .’'ـ-]*$/u);
const recipient = z.object({ recipientFirst: name, recipientLast: name });

export function guestRecipient(guest: boolean, recipientFirst?: string | null, recipientLast?: string | null) {
  if (!guest) {
    if (recipientFirst != null || recipientLast != null) throw new CustomError("Guest fields require a guest session", 400);
    return;
  }
  const parsed = recipient.safeParse({ recipientFirst, recipientLast });
  if (!parsed.success) throw new CustomError("Enter the recipient's first and last names", 400);
  return parsed.data;
}

export function checkoutEmail(context: Identity, guestEmail?: string | null) {
  if (!context.user?.isGuest) {
    if (guestEmail != null) throw new CustomError("Account email cannot be overridden", 400);
    if (!context.user?.email) throw new CustomError("Customer email is required", 400);
    return context.user.email;
  }
  const parsed = address.safeParse(guestEmail);
  if (!parsed.success) throw new CustomError("A valid guest email is required", 400);
  return parsed.data;
}

// One guest ID can have many orders, but a verified inbox must never inherit
// purchases for another address. Lock it within the reservation transaction.
export async function bindGuestCheckout(customerId: string, email: string, session: ClientSession) {
  const match = await Customer.updateOne({
    _id: customerId, isGuest: true, $or: [{ guestEmail: { $exists: false } }, { guestEmail: email }],
  }, {
    $set: { guestEmail: email }, $unset: { abandonedAt: 1 },
  }, { session });
  if (match.matchedCount !== 1) throw new CustomError("Guest session or contact email changed", 409);
}
