"use strict";
const Vendor = require("../../Model/vendorModel");
const Order = require("../../Model/orderModel");
const Message = require("../../Model/notificationModel");
const PhysicalProduct = require("../../Model/physicalProductModel");
const DigitalProduct = require("../../Model/digitalProductModel");

module.exports = {
  Query: {
    getAllCardDashboard: async () => {
      // The legacy earnings card is denominated in USD. Never add unlike currencies.
      const [totals, vendors, message, physical, digital] = await Promise.all([
        Order.aggregate([
          { $match: { paymentStatus: "PAID", disputedAt: null, currency: { $in: ["USD", "usd", null] } } },
          { $group: { _id: null, total: { $sum: "$finalTotal" } } },
        ]),
        Vendor.countDocuments(), Message.countDocuments(),
        PhysicalProduct.countDocuments(), DigitalProduct.countDocuments(),
      ]);
      return { earning: totals[0]?.total ?? 0, vendors, message, products: physical + digital };
    },
  },
};
