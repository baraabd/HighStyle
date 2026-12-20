import type { ClientSession } from "mongoose";
import Customer = require("../Model/customerModel");
import type Order = require("../Model/orderModel");
import { requireCustomer, type Identity } from "../Security/access";
import CustomError = require("../Utilities/CustomError");

type Purchase = InstanceType<typeof Order>;
export type PaymentAmounts = { amountMinor?: number | null; walletMinor?: number | null; currency: string };

export const MINIMUM_CARD_MINOR = 50;
const maximumBalance = 2_147_483_647; // GraphQL Int, in USD cents.

export async function walletBalanceMinor(context: Identity) {
  const customerId = requireCustomer(context);
  if (context.user?.isGuest) return 0;
  const customer = await Customer.findOne({ _id: customerId, isGuest: { $ne: true } })
    .select("+walletAvailableMinor").lean();
  const available = customer?.walletAvailableMinor ?? 0;
  if (!Number.isSafeInteger(available) || available < 0 || available > maximumBalance) {
    throw new CustomError("Wallet requires reconciliation", 409);
  }
  return available;
}

// The gross order value never changes. Stripe only sees the remainder.
export function cardAmountMinor({ amountMinor, walletMinor, currency }: PaymentAmounts) {
  const credit = walletMinor ?? 0;
  if (amountMinor == null || !Number.isSafeInteger(amountMinor) || !Number.isSafeInteger(credit) ||
      credit < 0 || (credit && currency !== "usd") || amountMinor - credit < MINIMUM_CARD_MINOR) {
    throw new CustomError("Invalid payment allocation", 400);
  }
  return amountMinor - credit;
}

export function walletRequest(value: number | null | undefined, guest: boolean) {
  const amount = value ?? 0;
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > maximumBalance) {
    throw new CustomError("Invalid wallet amount", 400);
  }
  if (guest && amount) throw new CustomError("A customer account is required to use credit", 403);
  return amount;
}

// The order records the state transition in the same transaction. Replays always
// load that order first, so a second delivery cannot spend or release funds twice.
async function moveCredit(customer: unknown, available: number, held: number, session: ClientSession) {
  if (!session.inTransaction()) throw new Error("Wallet changes require a MongoDB transaction");
  const result = await Customer.updateOne({
    _id: customer, isGuest: { $ne: true },
    ...(available < 0 && { walletAvailableMinor: { $gte: -available } }),
    ...(available > 0 && { walletAvailableMinor: { $lte: maximumBalance - available } }),
    ...(held < 0 && { walletHeldMinor: { $gte: -held } }),
  }, { $inc: { walletAvailableMinor: available, walletHeldMinor: held } }, { session });
  if (result.modifiedCount !== 1) throw new CustomError("Wallet balance changed or is unavailable", 409);
}

export async function reserveWallet(customerId: string, amount: number, session: ClientSession) {
  if (amount) await moveCredit(customerId, -amount, amount, session);
}

export async function settleWallet(order: Purchase, session: ClientSession, state: "CAPTURED" | "RELEASED" | "REFUNDED") {
  const amount = order.walletMinor;
  if (!amount || order.walletStatus === state) return;
  cardAmountMinor(order);
  if (!order.customer || order.walletStatus !== (state === "REFUNDED" ? "CAPTURED" : "HELD")) {
    throw new CustomError("Wallet allocation requires reconciliation", 409);
  }
  await moveCredit(order.customer, state === "CAPTURED" ? 0 : amount, state === "REFUNDED" ? 0 : -amount, session);
  order.walletStatus = state;
}
