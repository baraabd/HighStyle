const categorySubcategoryResolver = require("./categorySubcategoryResolver");
const couponResolver = require("./couponResolver");
const fieldResolver = require("./fieldResolver");
const permissionsResolver = require("./permissionsResolver");
const productResolvers = require("./productResolver");
const cartResolvers = require("./cartResolver");
const userResolver = require("./userResolver");
const vendorResolver = require("./vendorResolver");
const salesResolver = require("./salesResolver");
const mediaResolver = require("./mediaResolver");
const customerResolver = require("./customerResolver");
const menuResolvers = require("./menuResolver");
const pageResolvers = require("./pageResolver");
const orderResolvers = require("./orderResolver");
const notificationResolver = require("./notificationResolver");
const favouriteResolver = require("./favouriteResolver");
const reviewResolvers = require("./reviewResolver");
const comingsoonResolver = require("./comingsoonResolver");
const emailresolvers = require("./emailResolver");
const dashboardResolver = require("./dashboardResolver");

const { mergeResolvers } = require("../support/mergeResolvers");
const { secureResolvers } = require("../../Security/resolverPolicy");

const resolver = mergeResolvers([
  { name: "gulf", resolvers: require("./gulfResolver") },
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

module.exports = secureResolvers(resolver);
