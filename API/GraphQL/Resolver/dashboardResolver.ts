import Vendor = require("../../Model/vendorModel");
import Order = require("../../Model/orderModel");
import Message = require("../../Model/notificationModel");
import PhysicalProduct = require("../../Model/physicalProductModel");
import DigitalProduct = require("../../Model/digitalProductModel");

export = {
  Query: {
    getAllCardDashboard: async () => {
      // The legacy earnings card is denominated in USD. Never add unlike currencies.
      const [totals, vendors, message, physical, digital] = await Promise.all([
        Order.aggregate<{ total: number }>([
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
