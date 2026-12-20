import { gql } from "graphql-tag";

export = gql`
  type ExchangeReturn {
    originalOrder: ID!
    lineIndex: Int!
    status: String!
    deadline: String!
    receivedAt: String
  }

  extend type Order { exchange: ExchangeReturn }

  type ExchangeOption {
    lineIndex: Int!
    sizes: [String!]!
    colors: [String!]!
    deadline: String
    eligible: Boolean!
    reason: String
    replacementOrderId: ID
    returnStatus: String
  }

  input InstantExchangeInput {
    orderId: ID!
    lineIndex: Int!
    size: String
    color: String
    unused: Boolean!
    tags: Boolean!
    packaging: Boolean!
  }

  extend type Query {
    exchangeOptions(orderId: ID!): [ExchangeOption!]!
  }

  extend type Mutation {
    requestInstantExchange(input: InstantExchangeInput!): ExchangeOption!
    receiveExchangeReturn(replacementOrderId: ID!): ExchangeReturn!
  }
`;
