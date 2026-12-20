import { gql } from "graphql-tag";

export = gql`
  extend type Customer { isGuest: Boolean! }
  extend type Mutation {
    beginGuestCheckout: Customer!
    requestGuestUpgrade(orderId: ID!, locale: String!): Boolean!
    claimGuestOrder(token: String!): Customer!
  }
`;
