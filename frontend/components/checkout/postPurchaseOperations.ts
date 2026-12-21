import { gql, type TypedDocumentNode } from "@apollo/client";
import type { Confirmation } from "../../GraphQL/Mutations/orderMutations";
import type { Address } from "../../GraphQL/Queries/orderQueries";
import type { Product } from "../../GraphQL/Queries/productQueries";

type OrderId = { orderId: string };
type Reference = { id: string };
type AddOn = OrderId & {
  productId: string;
  quantity: number;
  color?: string;
  size?: string;
  requestKey: string;
  locale: string;
  expectedUnitMinor: number;
};

export const EDIT_ADDRESS: TypedDocumentNode<{ editOrderAddress: Reference }, OrderId & { shippingAddress: Address }> = gql`
  mutation EditOrderAddress($orderId: ID!, $shippingAddress: ShippingAddressInput!) {
    editOrderAddress(orderId: $orderId, shippingAddress: $shippingAddress) { id }
  }
`;

export const CANCEL_PAID: TypedDocumentNode<{ cancelPaidOrder: Reference }, OrderId> = gql`
  mutation CancelPaidOrder($orderId: ID!) {
    cancelPaidOrder(orderId: $orderId) { id }
  }
`;

export const ADD_ITEM: TypedDocumentNode<{ addOrderItem: Confirmation }, AddOn> = gql`
  mutation AddOrderItem($orderId: ID!, $productId: ID!, $quantity: Int!, $color: String, $size: String,
    $requestKey: String!, $locale: String!, $expectedUnitMinor: Int!) {
    addOrderItem(orderId: $orderId, productId: $productId, quantity: $quantity, color: $color, size: $size,
      requestKey: $requestKey, locale: $locale, expectedUnitMinor: $expectedUnitMinor) {
      order paymentIntentClientSecret
    }
  }
`;

export type Option = Pick<Product, "id" | "title" | "status" | "availableQuantity" | "price" |
  "cjCountryCode" | "discount" | "colors" | "sizes" | "images">;

export const ADD_ON_OPTIONS: TypedDocumentNode<{
  physicalProducts: { products: Option[] | null; totalPages: number } | null;
}, { search: string; page: number }> = gql`
  query AddOnOptions($search: String!, $page: Int!) {
    physicalProducts(pagination: { page: $page, limit: 6 }, search: $search, sort: featured) {
      products { id title status price discount availableQuantity sizes colors images cjCountryCode }
      totalPages
    }
  }
`;

export const REQUEST_UPGRADE: TypedDocumentNode<{ requestGuestUpgrade: boolean }, OrderId & { locale: string }> = gql`
  mutation RequestGuestUpgrade($orderId: ID!, $locale: String!) {
    requestGuestUpgrade(orderId: $orderId, locale: $locale)
  }
`;

export const CLAIM_ORDER: TypedDocumentNode<{ claimGuestOrder: Reference }, { token: string }> = gql`
  mutation ClaimGuestOrder($token: String!) { claimGuestOrder(token: $token) { id } }
`;
