import contracts = require("../../Domain/commerceContracts");

// Keep API names here; the domain vocabulary does not depend on GraphQL.
const PUBLIC_COMMERCE_ENUMS = Object.freeze({
  ProductType: contracts.PRODUCT_TYPES,
  ProductStatus: contracts.PRODUCT_STATUSES,
  LicenseType: contracts.LICENSE_TYPES,
  OrderStatus: contracts.ORDER_STATUSES,
  PaymentStatus: contracts.PAYMENT_STATUSES,
  TransactionStatus: contracts.TRANSACTION_STATUSES,
});

function commerceEnumsSDL(): string {
  return Object.entries(PUBLIC_COMMERCE_ENUMS)
    .map(([name, values]) => `enum ${name} {\n  ${values.join("\n  ")}\n}`)
    .join("\n\n");
}

export { PUBLIC_COMMERCE_ENUMS, commerceEnumsSDL };
Object.freeze(exports);
