import { gql } from "graphql-tag";

export = gql`
  enum ReplenishmentAction { SKIP DEFER CANCEL }
  enum ReplenishmentStatus { ACTIVE CANCELLED }
  enum ReplenishmentResult { IN_CART UNAVAILABLE }

  type ReplenishmentOption {
    lineId: ID!
    productId: ID!
    title: String!
    size: String!
    color: String!
    quantity: Int!
    unitAmountMinor: Int!
    available: Boolean!
  }

  type ReplenishmentPlan {
    id: ID!
    orderId: ID!
    lineId: ID!
    productId: ID!
    title: String!
    size: String!
    color: String!
    quantity: Int!
    intervalDays: Int!
    nextAt: String!
    revision: Int!
    status: ReplenishmentStatus!
    lastResult: ReplenishmentResult
  }

  extend type Query {
    replenishmentOptions(orderId: ID!): [ReplenishmentOption!]!
    replenishmentPlans: [ReplenishmentPlan!]!
  }
  extend type Mutation {
    reorderItem(orderId: ID!, lineId: ID!): Cart!
    subscribeItem(orderId: ID!, lineId: ID!, intervalDays: Int!): ReplenishmentPlan!
    changeReplenishment(id: ID!, revision: Int!, action: ReplenishmentAction!): ReplenishmentPlan!
  }
`;
