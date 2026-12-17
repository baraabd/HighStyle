const gulfTypeDef = require("./gulfTypeDef");
const gql = require("graphql-tag");
const commerceTypeDef = require("./commerceTypeDef");
const userTypeDefs = require("./userTypeDef");
const categorySubcategoryTypeDef = require("./categorySubcategoryTypeDef");
const productTypeDef = require("./productTypeDef");
const couponTypeDef = require("./couponTypeDef");
const permissionsTypeDef = require("./permissionsTypeDef");
const vendorTypeDefs = require("./vendorTypeDef");
const salesTypeDef = require("./salesTypeDef");
const mediaTypeDef = require("./mediaTypeDef");
const customerTypeDef = require("./customerTypeDef");
const menuTypeDefs = require("./menuTypeDef");
const pageTypeDef = require("./pageTypeDef");
const cartTypeDefs = require("./cartTypeDef");
const orderTypeDefs = require("./orderTypeDef");
const notificationTypeDefs = require("./notificationTypeDef");
const favouriteTypeDef = require("./favouriteTypeDef");
const reviewTypeDef = require("./reviewTypeDef");
const comingsoonTypeDef = require("./comingsoonTypeDef");
const emailTypeDef = require("./emailTypeDef");
const dashboardTypeDef = require("./dashboardTypeDef");

const typeDefs = gql`
  ${commerceTypeDef}
  ${userTypeDefs}
  ${categorySubcategoryTypeDef}
  ${productTypeDef}
  ${couponTypeDef}
  ${permissionsTypeDef}
  ${vendorTypeDefs}
  ${salesTypeDef}
  ${mediaTypeDef}
  ${customerTypeDef}
  ${menuTypeDefs}
  ${pageTypeDef}
  ${cartTypeDefs}
  ${orderTypeDefs}
  ${notificationTypeDefs}
  ${favouriteTypeDef}
  ${reviewTypeDef}
  ${comingsoonTypeDef}
  ${emailTypeDef}
  ${dashboardTypeDef}
  ${gulfTypeDef}
`;

module.exports = typeDefs;
