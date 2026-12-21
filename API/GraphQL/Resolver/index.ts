import cjResolver = require("./cjResolver");
import trackingResolver = require("./trackingResolver");
import exchangeResolver = require("./exchangeResolver");
import walletResolver = require("./walletResolver");
import replenishmentResolver = require("./replenishmentResolver");
import categorySubcategoryResolver = require("./categorySubcategoryResolver");
import couponResolver = require("./couponResolver");
import fieldResolver = require("./fieldResolver");
import permissionsResolver = require("./permissionsResolver");
import productResolvers = require("./productResolver");
import cartResolvers = require("./cartResolver");
import userResolver = require("./userResolver");
import vendorResolver = require("./vendorResolver");
import salesResolver = require("./salesResolver");
import mediaResolver = require("./mediaResolver");
import customerResolver = require("./customerResolver");
import menuResolvers = require("./menuResolver");
import pageResolvers = require("./pageResolver");
import orderResolvers = require("./orderResolver");
import notificationResolver = require("./notificationResolver");
import favouriteResolver = require("./favouriteResolver");
import reviewResolvers = require("./reviewResolver");
import comingsoonResolver = require("./comingsoonResolver");
import emailresolvers = require("./emailResolver");
import dashboardResolver = require("./dashboardResolver");

import { mergeResolvers } from "../support/mergeResolvers";
import { secureResolvers } from "../../Security/resolverPolicy";

import gulfResolver = require("./gulfResolver");

const resolver = mergeResolvers([
  { name: "cj", resolvers: cjResolver },
  { name: "gulf", resolvers: gulfResolver },
  { name: "tracking", resolvers: trackingResolver },
  { name: "exchange", resolvers: exchangeResolver },
  { name: "wallet", resolvers: walletResolver },
  { name: "replenishment", resolvers: replenishmentResolver },
  { name: "users", resolvers: userResolver },
  { name: "customers", resolvers: customerResolver },
  { name: "categories", resolvers: categorySubcategoryResolver },
  { name: "coupons", resolvers: couponResolver },
  { name: "products", resolvers: productResolvers },
  { name: "carts", resolvers: cartResolvers },
  { name: "permissions", resolvers: permissionsResolver },
  { name: "vendors", resolvers: vendorResolver },
  { name: "sales", resolvers: salesResolver },
  { name: "media", resolvers: mediaResolver },
  { name: "menus", resolvers: menuResolvers },
  { name: "pages", resolvers: pageResolvers },
  { name: "orders", resolvers: orderResolvers },
  { name: "notifications", resolvers: notificationResolver },
  { name: "favourites", resolvers: favouriteResolver },
  { name: "reviews", resolvers: reviewResolvers },
  { name: "comingSoon", resolvers: comingsoonResolver },
  { name: "dashboard", resolvers: dashboardResolver },
  { name: "email", resolvers: emailresolvers },
  { name: "fields", resolvers: fieldResolver },
]);

export = secureResolvers(resolver);
