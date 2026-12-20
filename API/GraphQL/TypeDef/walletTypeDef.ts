import { gql } from "graphql-tag";

export = gql`
  extend type PhysicalProduct { warrantyMonths: Int manualText: String }
  extend type DigitalProduct { warrantyMonths: Int manualText: String }
  extend input PhysicalProductInput { warrantyMonths: Int manualText: String }
  extend input DigitalProductInput { warrantyMonths: Int manualText: String }
  extend input UpdatePhysicalProductInput { warrantyMonths: Int manualText: String }
  extend input UpdateDigitalProductInput { warrantyMonths: Int manualText: String }

  type PurchaseWalletItem {
    lineId: ID!
    productId: ID
    title: String!
    size: String
    color: String
    quantity: Int!
    unitAmountMinor: Int
    totalAmountMinor: Int
    warrantyMonths: Int
    warrantyExpiresAt: String
    hasManual: Boolean!
  }

  type PurchaseInvoice {
    number: String!
    kind: String!
    issuedAt: String!
    currency: String!
    scale: Int!
    amountMinor: Int!
    shippingMinor: Int!
    dutyMinor: Int!
    taxMinor: Int
    issuerName: String
    issuerAddress: String
    issuerTaxId: String
    buyerName: String
    buyerAddress: String
    buyerEmail: String
  }

  type PurchaseWallet {
    orderId: ID!
    invoice: PurchaseInvoice
    items: [PurchaseWalletItem!]!
  }

  extend type Query {
    purchaseWallet(orderId: ID!): PurchaseWallet
    purchaseManual(orderId: ID!, lineId: ID!): String!
  }
`;
