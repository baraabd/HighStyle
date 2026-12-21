import { gql } from "graphql-tag";
import { cjReturnTypes } from "../../Cj/paymentGraph";

export = gql`
  ${cjReturnTypes}
  extend type PhysicalProduct { cjCountryCode: String cjSyncedAt: String cjVariantKey: String }
  type CjSync {
    id: ID! status: String! country: String! keyword: String count: Int! page: Int! variants: Int!
    totalPages: Int errorCode: String updatedAt: String!
  }
  type CjAttempt {
    id: ID! orderId: ID! status: String! attemptNo: Int!
    errorCode: String durationMs: Int createdAt: String!
  }
  type CjDispatch {
    orderId: ID! cjOrderId: String status: String! pendingAction: String
    trackingNumber: String carrier: String updatedAt: String!
  }
  type CjOperations {
    revision: Int! paused: Boolean! reason: String queued: Int! delayed: Int! failed: Int! active: Int!
    runs: [CjSync!]! orders: [CjDispatch!]! attempts: [CjAttempt!]!
  }
  extend type Query { cjOperations: CjOperations! }
  extend type Mutation {
    syncCjCatalog(country: String!, keyword: String!, page: Int = 1, trending: Boolean = true, markupBps: Int = 3000): Boolean!
    setCjPause(revision: Int!, paused: Boolean!, reason: String!): Boolean!
    simulateCjOrder(expectedStatus: String!, orderId: ID!, action: String!, trackingNumber: String): Boolean!
  }
`;
