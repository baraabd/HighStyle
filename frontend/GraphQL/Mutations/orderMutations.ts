import { gql, type TypedDocumentNode } from "@apollo/client";
import type { Address, Order } from "../Queries/orderQueries";

export type Confirmation = { order: string | null; paymentIntentClientSecret: string | null };
type OrderInput = { customerId: string; cartId: string; shippingAddress: Address; locale?: string };

export const CREATE_ORDER: TypedDocumentNode<{ AddOrder: Confirmation | null }, OrderInput> = gql`
  mutation AddOrder(
    $customerId: ID!
    $cartId: ID!
    $shippingAddress: ShippingAddressInput!
    $locale: String
  ) {
    AddOrder(
      customerId: $customerId
      cartId: $cartId
      shippingAddress: $shippingAddress
      locale: $locale
    ) {
      order
      paymentIntentClientSecret
    }
  }
`;

export const CANCEL_CHECKOUT: TypedDocumentNode<{ cancelCheckout: Pick<Order, "id" | "paymentStatus" | "orderStatus"> | null }, { orderId: string }> = gql`
  mutation CancelCheckout($orderId: ID!) {
    cancelCheckout(orderId: $orderId) {
      id
      paymentStatus
      orderStatus
    }
  }
`;
