import { gql } from "@apollo/client";

export const GET_TRANSACTION = gql`
  query GetAllTransactions($page: Int, $limit: Int) {
    getAllTransactions(page: $page, limit: $limit) {
      totalCount
      totalPages
      currentPage
      transactions {
        id
        order {
          user { firstname }
          finalTotal
          currency
          paymentStatus
          orderStatus
          shippingAddress { city }
        }
        transactionId
        createdAt
      }
    }
  }
`;

export const GET_ORDER_LIST = gql`
  query GetAllOrders($page: Int, $limit: Int) {
    getAllOrders(page: $page, limit: $limit) {
      totalCount
      totalPages
      currentPage
      orders {
        id
        user {
          id
          email
          firstname
          lastname
          image
        }
        products {
          productType
          productId
          quantity
        }
        finalTotal
        currency
        isGulf
        isCjSandbox
        exchange { status }
        paymentStatus
        orderStatus
        shippingAddress {
          street
          city
          state
          postalCode
          country
        }
        createdAt
        updatedAt
      }
    }
  }
`;

export type OrderSummary = {
  getAllOrders: {
    totalCount: number;
    orders: Pick<import("@/Components/Sales/order").SalesOrder, "id" | "finalTotal" | "currency" | "paymentStatus" | "orderStatus">[];
  } | null;
};

export const GET_ORDER_SUMMARY = gql`
  query OrderSummary($page: Int!, $limit: Int!) {
    getAllOrders(page: $page, limit: $limit) {
      totalCount
      orders { id finalTotal currency paymentStatus orderStatus }
    }
  }
`;
