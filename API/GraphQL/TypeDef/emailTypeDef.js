const gql = require("graphql-tag");

const emailTypeDef = gql`
  input InvoiceUserInput {
    email: String!
    firstname: String!
    lastname: String!
  }

  input InvoiceInput {
    id: ID!
    user: InvoiceUserInput!
    products: [OrderProductInput!]!
    finalTotal: Float!
    paymentStatus: String!
    orderStatus: String!
    shippingAddress: ShippingAddressInput!
    createdAt: String!
    updatedAt: String!
  }

  type Mutation {
    sendInvoiceEmail(invoice: InvoiceInput!, pdfBase64: String!): Boolean
  }
`;

module.exports = emailTypeDef;
