"use strict";
const gql = require("graphql-tag");
module.exports = gql`
  extend type Order { isGulf: Boolean! }

  type GulfItem {
    id: ID!
    title: String!
    SKU: String!
    sizes: [String!]!
    colors: [String!]!
    images: [String!]!
    description: String
    availableQuantity: Int!
    returnable: Boolean!
    currency: String!
    scale: Int!
    unitMinor: Int!
  }
  type GulfQuote {
    key: String!
    currency: String!
    carrier: String!
    daysMin: Int!
    daysMax: Int!
    terms: String!
    unitMinor: Int!
    shippingMinor: Int!
    taxMinor: Int!
    dutyMinor: Int!
    totalMinor: Int!
    scale: Int!
    payable: Boolean!
    methods: [String!]!
    customsNote: String
  }
  input GulfCheckoutInput {
    productId: ID!
    quantity: Int!
    requestKey: String!
    paymentMethod: String
    quoteKey: String!
    locale: String!
    firstName: String!
    lastName: String!
    phone: String!
    street: String!
    city: String!
    state: String!
    postalCode: String!
    country: String!
    shortAddress: String
  }
  type GulfShipment {
    carrier: String!
    trackingNumber: String!
    trackingUrl: String
    status: String!
    labelCreatedAt: String
    pickedUpAt: String
    inTransitAt: String
    customsClearanceAt: String
    outForDeliveryAt: String
    deliveredAt: String
    exceptionAt: String
    updatedAt: String
  }
  type GulfReturn {
    status: String!
    reason: String!
    quantity: Int!
    note: String
    evidence: [String!]
    rma: String
    address: String
    labelUrl: String
    deductionMinor: Int
    refundMinor: Int
    reviewNote: String
    carrier: String
    trackingNumber: String
    deadline: String!
    refundId: String
    createdAt: String!
  }
  type GulfJourney {
    orderId: ID!
    bgOrderId: ID
    externalOrderId: ID
    createdAt: String!
    paymentStatus: String!
    orderStatus: String!
    dispatchStatus: String!
    dispatchError: String
    dispatchLog: [String!]
    dispatchAttempts: Int
    trackingError: String
    canUploadLabel: Boolean!
    canDispatch: Boolean!
    reconciliationPending: Boolean
    labelStatus: String
    supplierStatus: String
    invoice: String
    hsCode: String
    country: String!
    carrier: String!
    amountMinor: Int!
    shippingMinor: Int!
    refundedAmountMinor: Int!
    scale: Int!
    currency: String!
    quantity: Int!
    title: String!
    deliveredAt: String
    returnDeadline: String
    returnable: Boolean!
    shipments: [GulfShipment!]!
    returnRequest: GulfReturn
  }
  type GulfSyncRun {
    id: ID!
    source: String!
    status: String!
    count: Int!
    errorCode: String
    createdAt: String
    updatedAt: String
  }
  input GulfReturnInput {
    orderId: ID!
    reason: String!
    quantity: Int!
    unused: Boolean!
    tags: Boolean!
    packaging: Boolean!
    note: String
    evidence: [String!]
  }
  input GulfShipInput { orderId: ID! carrier: String! trackingNumber: String! }
  input GulfReviewInput {
    orderId: ID!
    action: String!
    rma: String
    address: String
    labelUrl: String
    deductionMinor: Int
    note: String
  }
  extend type Query {
    gulfCatalog(country: String!, page: Int, limit: Int): [GulfItem!]!
    gulfQuotes(productId: ID!, country: String!, quantity: Int!): [GulfQuote!]!
    gulfJourney(orderId: ID!): GulfJourney
    gulfOperations(page: Int, limit: Int): [GulfJourney!]!
    gulfSyncRuns: [GulfSyncRun!]!
  }
  extend type Mutation {
    startGulfCheckout(input: GulfCheckoutInput!): CreateOrderResponses!
    requestGulfReturn(input: GulfReturnInput!): GulfReturn!
    shipGulfReturn(input: GulfShipInput!): GulfReturn!
    reviewGulfReturn(input: GulfReviewInput!): GulfReturn!
    syncGulfCatalog: GulfSyncRun!
    retryGulfDispatch(orderId: ID!): Boolean!
    reconcileGulfDispatch(orderId: ID!, externalOrderId: Int!): Boolean!
    pollGulfTracking(orderId: ID!): Boolean!
    uploadGulfLabel(orderId: ID!, trackingNumber: String!, carrier: String!, pdfBase64: String!): Boolean!
  }
`;
