"use strict";
const CustomError = require("../../Utilities/CustomError");
const Customer = require("../../Model/customerModel");
const Journey = require("../../Model/checkoutJourneyModel");
const Order = require("../../Model/orderModel");
const { requireCustomer } = require("../../Security/access");

const STAGES = Object.freeze(["PRODUCT_VIEW", "CART_REVIEW", "ADDRESS_STARTED", "ADDRESS_READY", "PAYMENT_REVIEW"]);
const DATA_RETENTION_DAYS = 90;

function lookbackDays(value = 30) {
  if (!Number.isSafeInteger(value) || value < 1 || value > 90) throw new CustomError("Funnel lookback must be 1–90 days", 400);
  return value;
}
function summarizeJourney(rows = [], paidOrders = 0, days = 30) {
  const count = new Map(rows.filter(r => STAGES.includes(r._id)).map(r => [r._id, r.customers]));
  return {
    days,
    steps: STAGES.map(stage => ({ stage, customers: Number.isSafeInteger(count.get(stage)) ? count.get(stage) : 0 })),
    paidOrders,
    note: "Opted-in journey stages count distinct customers. Paid orders are verified business records; they are not a directly comparable conversion denominator."
  };
}
async function preferences(context) {
  const id = requireCustomer(context);
  const customer = await Customer.findById(id).select("journeyAnalyticsConsent cartReminderConsent").lean();
  if (!customer) throw new CustomError("Customer not found", 404);
  return { analytics: customer.journeyAnalyticsConsent === true, reminders: customer.cartReminderConsent === true };
}
const checkoutJourneyResolver = {
  Query: {
    checkoutPreferences: async (_root, _args, context) => preferences(context),
    checkoutFunnel: async (_root, { days = 30 }) => {
      const windowDays = lookbackDays(days);
      const since = new Date(Date.now() - windowDays * 86400000);
      // Only aggregate counts leave the service; customer IDs never enter GraphQL responses.
      const [rows, paidOrders] = await Promise.all([
        Journey.aggregate([
          { $match: { createdAt: { $gte: since } } },
          { $group: { _id: { customer: "$customer", stage: "$stage" } } },
          { $group: { _id: "$_id.stage", customers: { $sum: 1 } } }
        ]),
        Order.countDocuments({ createdAt: { $gte: since }, paymentStatus: "PAID" })
      ]);
      return summarizeJourney(rows, paidOrders, windowDays);
    }
  },
  Mutation: {
    updateCheckoutPreferences: async (_root, { analytics, reminders }, context) => {
      const id = requireCustomer(context);
      // Explicit opt-in; toggling off immediately erases previously recorded journey events.
      const customer = await Customer.findByIdAndUpdate(id, {
        $set: { journeyAnalyticsConsent: analytics === true, cartReminderConsent: reminders === true, consentUpdatedAt: new Date() }
      }, { new: true, runValidators: true });
      if (!customer) throw new CustomError("Customer not found", 404);
      if (analytics !== true) await Journey.deleteMany({ customer: id });
      return { analytics: customer.journeyAnalyticsConsent === true, reminders: customer.cartReminderConsent === true };
    },
    recordCheckoutStep: async (_root, { stage }, context) => {
      const id = requireCustomer(context);
      if (!STAGES.includes(stage)) throw new CustomError("Unsupported journey stage", 400);
      // Re-read consent on each write to honor opt-out in other tabs/devices.
      const customer = await Customer.findById(id).select("journeyAnalyticsConsent").lean();
      if (!customer?.journeyAnalyticsConsent) return false;
      const day = new Date().toISOString().slice(0, 10);
      await Journey.updateOne({ customer: id, stage, day }, { $setOnInsert: { customer: id, stage, day } }, { upsert: true });
      return true;
    }
  }
};
module.exports = { ...checkoutJourneyResolver, STAGES, DATA_RETENTION_DAYS, lookbackDays, summarizeJourney };
