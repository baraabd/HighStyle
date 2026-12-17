import { gql } from "graphql-tag";
import { commerceEnumsSDL } from "../support/commerceEnums";

export = gql`
  ${commerceEnumsSDL()}

  scalar Upload

  input PaginationInput {
    page: Int!
    limit: Int!
  }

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
