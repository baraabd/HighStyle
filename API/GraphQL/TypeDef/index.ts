import cjTypeDef = require("./cjTypeDef");
import trackingTypeDef = require("./trackingTypeDef");
import exchangeTypeDef = require("./exchangeTypeDef");
import walletTypeDef = require("./walletTypeDef");
import replenishmentTypeDef = require("./replenishmentTypeDef");
import savedCartTypeDef = require("./savedCartTypeDef");
import discoveryTypeDef = require("./discoveryTypeDef");
import checkoutTypeDef = require("./checkoutTypeDef");
import guestTypeDef = require("./guestTypeDef");
import gulfTypeDef = require("./gulfTypeDef");
import { gql } from "graphql-tag";
import commerceTypeDef = require("./commerceTypeDef");
import userTypeDefs = require("./userTypeDef");
import categorySubcategoryTypeDef = require("./categorySubcategoryTypeDef");
import productTypeDef = require("./productTypeDef");
import couponTypeDef = require("./couponTypeDef");
import permissionsTypeDef = require("./permissionsTypeDef");
import vendorTypeDefs = require("./vendorTypeDef");
import salesTypeDef = require("./salesTypeDef");
import mediaTypeDef = require("./mediaTypeDef");
import customerTypeDef = require("./customerTypeDef");
import menuTypeDefs = require("./menuTypeDef");
import pageTypeDef = require("./pageTypeDef");
import cartTypeDefs = require("./cartTypeDef");
import orderTypeDefs = require("./orderTypeDef");
import notificationTypeDefs = require("./notificationTypeDef");
import favouriteTypeDef = require("./favouriteTypeDef");
import reviewTypeDef = require("./reviewTypeDef");
import comingsoonTypeDef = require("./comingsoonTypeDef");
import emailTypeDef = require("./emailTypeDef");
import dashboardTypeDef = require("./dashboardTypeDef");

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
  ${trackingTypeDef}
  ${exchangeTypeDef}
  ${walletTypeDef}
  ${replenishmentTypeDef}
  ${savedCartTypeDef}
  ${discoveryTypeDef}
  ${guestTypeDef}
  ${checkoutTypeDef}
  ${cjTypeDef}
`;

export = typeDefs;
