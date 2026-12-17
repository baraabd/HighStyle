"use strict";
// @ts-check
const contracts = require("../../Domain/commerceContracts");

// Keep API names here; the domain vocabulary does not depend on GraphQL.
const PUBLIC_COMMERCE_ENUMS = Object.freeze({
  ProductType: contracts.PRODUCT_TYPES,
  ProductStatus: contracts.PRODUCT_STATUSES,
  LicenseType: contracts.LICENSE_TYPES,
  OrderStatus: contracts.ORDER_STATUSES,
  PaymentStatus: contracts.PAYMENT_STATUSES,
  TransactionStatus: contracts.TRANSACTION_STATUSES,
});

/** @returns {string} */
function commerceEnumsSDL() {
  return Object.entries(PUBLIC_COMMERCE_ENUMS)
    .map(([name, values]) => `enum ${name} {\n  ${values.join("\n  ")}\n}`)
    .join("\n\n");
}

module.exports = Object.freeze({ PUBLIC_COMMERCE_ENUMS, commerceEnumsSDL });
