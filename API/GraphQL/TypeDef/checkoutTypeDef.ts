import { gql } from "graphql-tag";

// Additive checkout contracts keep existing cart, merchant and Gulf clients working.
export = gql`
  extend input ShippingAddressInput { unit: String }
  extend type ShippingAddressType { unit: String }
  extend input DiscoveryFilters { cjCountryCode: String }
  extend type ProductInCart { cjCountryCode: String }
  extend type SavedProduct { cjCountryCode: String }
  extend type OrderProduct { cjCountryCode: String }
  extend type Order {
    isCjSandbox: Boolean!
    cjReturnUntil: String
    walletMinor: Int
    editUntil: String
    parentOrder: ID
    cancellationRequestedAt: String
  }

  type CheckoutRate {
    currency: String!
    perUsd: Float!
    asOf: String!
  }

  extend type Query {
    walletBalanceMinor: Int!
    checkoutRates: [CheckoutRate!]!
  }

  extend type Mutation {
    startCartCheckout(
      customerId: ID!
      cartId: ID!
      shippingAddress: ShippingAddressInput!
      locale: String
      guestEmail: String
      recipientFirst: String
      recipientLast: String
      walletMinor: Int
      expectedTotalMinor: Int!
    ): CreateOrderResponses!
    editOrderAddress(orderId: ID!, shippingAddress: ShippingAddressInput!): Order!
    cancelPaidOrder(orderId: ID!): Order!
    addOrderItem(
      orderId: ID!
      productId: ID!
      quantity: Int!
      color: String
      size: String
      requestKey: String!
      expectedUnitMinor: Int!
      locale: String
    ): CreateOrderResponses!
  }
`;
