import { gql } from "graphql-tag";

export = gql`
  type DeliveryWindow { id: ID! start: String! end: String! }
  input DeliveryWindowInput { start: String! end: String! }
  type TrackingEvent { stage: String! at: String! }
  type OrderTracking {
    orderId: ID!
    revision: Int!
    orderStatus: OrderStatus!
    stage: String!
    isPhysical: Boolean!
    updatedAt: String!
    events: [TrackingEvent!]!
    shipments: [GulfShipment!]!
    arrival: DeliveryWindow
    slots: [DeliveryWindow!]!
    canReschedule: Boolean!
    canSchedule: Boolean!
    canRecordStage: Boolean!
    allowedStages: [String!]!
  }
  extend type Query {
    orderTracking(orderId: ID!): OrderTracking!
    manageOrderTracking(orderId: ID!): OrderTracking!
  }
  extend type Mutation {
    rescheduleDelivery(orderId: ID!, slotId: ID!, revision: Int!): OrderTracking!
    setDeliveryWindows(orderId: ID!, revision: Int!, windows: [DeliveryWindowInput!]!): OrderTracking!
    recordParcelStage(orderId: ID!, revision: Int!, carrier: String!, trackingNumber: String!, stage: String!): OrderTracking!
  }
`;
