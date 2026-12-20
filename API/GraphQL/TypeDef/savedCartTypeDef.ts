import { gql } from "graphql-tag";

export = gql`
  extend type ProductInCart {
    productType: ProductType
    categoryId: ID
  }

  type SavedProduct {
    _id: ID!
    ProductID: ID!
    productType: ProductType
    categoryId: ID
    title: String!
    image: String
    size: String
    color: String
    quantity: Int!
    "Displayed unit price when moved out of the active cart."
    price: Float!
    totalAmount: Float!
    "Latest discounted unit price, or null when the variant is no longer offered."
    currentPrice: Float
    available: Boolean!
  }

  extend type Cart {
    savedProducts: [SavedProduct!]!
  }

  extend type Mutation {
    saveCartItem(cartId: ID!, productId: ID!): Cart
    restoreCartItem(cartId: ID!, productId: ID!): Cart
    deleteSavedItem(cartId: ID!, productId: ID!): Cart
  }
`;
