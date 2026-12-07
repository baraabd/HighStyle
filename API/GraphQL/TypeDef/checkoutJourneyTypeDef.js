const gql = require("graphql-tag");
module.exports = gql`
  enum CheckoutStage { PRODUCT_VIEW CART_REVIEW ADDRESS_STARTED ADDRESS_READY PAYMENT_REVIEW }
  type CheckoutPreferences { analytics: Boolean! reminders: Boolean! }
  type CheckoutFunnelStep { stage: CheckoutStage! customers: Int! }
  type CheckoutFunnel {
    days: Int!
    steps: [CheckoutFunnelStep!]!
    paidOrders: Int!
    note: String!
  }
  extend type Query {
    checkoutPreferences: CheckoutPreferences!
    checkoutFunnel(days: Int = 30): CheckoutFunnel!
  }
  extend type Mutation {
    updateCheckoutPreferences(analytics: Boolean!, reminders: Boolean!): CheckoutPreferences!
    recordCheckoutStep(stage: CheckoutStage!): Boolean!
  }
`;
