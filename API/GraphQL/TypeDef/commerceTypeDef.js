const gql = require("graphql-tag");
const { commerceEnumsSDL } = require("../support/commerceEnums");

module.exports = gql`
  ${commerceEnumsSDL()}

  scalar Upload

  input ShippingAddressInput {
    street: String!
    city: String!
    state: String!
    postalCode: String!
    country: String!
  }

  input OrderProductInput {
    productType: ProductType!
    productId: ID!
    quantity: Int!
  }
`;
