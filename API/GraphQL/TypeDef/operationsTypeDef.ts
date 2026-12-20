import { gql } from "graphql-tag";

const operationsTypeDef = gql`
  type ProductPageCopy {
    titleAr: String!
    titleEn: String!
    storyAr: String!
    storyEn: String!
  }

  input ProductPageEdit {
    titleAr: String!
    titleEn: String!
    storyAr: String!
    storyEn: String!
    cover: Int!
    discount: Float!
    revision: Int!
  }

  extend type PhysicalProduct {
    pageCopy: ProductPageCopy
    pageRevision: Int!
  }

  type CheckoutBottleneck {
    step: String!
    dimension: String!
    segment: String!
    attempts: Int!
    exits: Int!
    previousAttempts: Int!
    previousExits: Int!
  }

  type StockAlternative {
    productId: ID!
    title: String!
    size: String
    color: String
  }

  type StockLine {
    orderId: ID!
    lineId: ID!
    title: String!
    quantity: Int!
    size: String
    color: String
    reported: Boolean!
    requestedProductId: ID
    requestedTitle: String
    alternatives: [StockAlternative!]!
  }

  extend type Query {
    checkoutBottlenecks: [CheckoutBottleneck!]!
    merchantStockLines(orderId: ID, before: ID): [StockLine!]!
    myStockExceptions(orderId: ID!): [StockLine!]!
  }

  extend type Mutation {
    publishProductPage(id: ID!, input: ProductPageEdit!): PhysicalProduct!
    markStockException(orderId: ID!, lineId: ID!, reported: Boolean!): Boolean!
    requestAlternative(orderId: ID!, lineId: ID!, productId: ID!): Boolean!
  }
`;

export = operationsTypeDef;
