import type { ProductType, OrderStatus, PaymentStatus, InventoryStatus } from "../../../API/Domain/commerceContracts";
import { gql, type TypedDocumentNode } from "@apollo/client";

export type { DeliveryAddress as Address } from "../../../API/shared/checkoutAddress.ts";
import type { DeliveryAddress as Address } from "../../../API/shared/checkoutAddress.ts";
export type OrderItem = {
  cjCountryCode?: string | null;
  productId: string;
  productType: ProductType;
  quantity: number;
  title: string | null;
  color: string | null;
  size: string | null;
  unitAmountMinor: number | null;
  totalAmountMinor: number | null;
};
export type Order = {
  id: string;
  products?: OrderItem[];
  finalTotal: number;
  currency: string | null;
  isGulf: boolean;
  isCjSandbox?: boolean;
  inventoryStatus: InventoryStatus | null;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  shippingAddress?: Address | null;
  createdAt: string;
  editUntil?: string | null;
  cancellationRequestedAt?: string | null;
  parentOrder?: string | null;
  walletMinor?: number | null;
};

// Only the order detail view needs line items and a delivery address.
type OrderVariables = { customerId: string; orderId?: string | null; details?: boolean };
export const GET_MY_ORDERS: TypedDocumentNode<{ GetMyOrder: Order[] | null }, OrderVariables> = gql`
  query GetMyOrder($customerId: ID!, $orderId: ID, $details: Boolean! = false) {
    GetMyOrder(customerId: $customerId, orderId: $orderId) {
      id
      products @include(if: $details) {
        cjCountryCode
        productType
        productId
        quantity
        title
        unitAmountMinor
        totalAmountMinor
        color
        size
      }
      editUntil
      parentOrder
      cancellationRequestedAt
      walletMinor
      finalTotal
      currency
      isGulf
      isCjSandbox
      inventoryStatus
      paymentStatus
      orderStatus
      shippingAddress @include(if: $details) {
        unit
        street
        city
        state
        postalCode
        country
      }
      createdAt
    }
  }
`;
