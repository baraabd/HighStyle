import { gql, type TypedDocumentNode } from "@apollo/client";
import type { WindowRange } from "./windows";
import type { SalesOrder } from "../order";

export type Delivery = {
  revision: number;
  stage: string;
  arrival: WindowRange | null;
  slots: WindowRange[];
  canSchedule: boolean;
  canRecordStage: boolean;
  allowedStages: string[];
  shipments: { carrier: string; trackingNumber: string; status: string }[];
};
export type OrderDetails = Pick<SalesOrder, "id" | "orderStatus" | "paymentStatus" | "isGulf" | "isCjSandbox"> & {
  exchange: { originalOrder: string; lineIndex: number; status: string; deadline: string; receivedAt: string | null } | null;
  products: { quantity: number; productId: string; title: string | null; size: string | null; color: string | null }[];
};
type Response = { getOrderById: OrderDetails | null; manageOrderTracking: Delivery };

export const DELIVERY: TypedDocumentNode<Response, { orderId: string }> = gql`
  query ManageDelivery($orderId: ID!) {
    getOrderById(id: $orderId) {
      id orderStatus paymentStatus isGulf isCjSandbox
      exchange { originalOrder lineIndex status deadline receivedAt }
      products { productId productType quantity title size color }
    }
    manageOrderTracking(orderId: $orderId) {
      revision stage canSchedule canRecordStage allowedStages
      arrival { start end }
      slots { start end }
      shipments { carrier trackingNumber status }
    }
  }
`;

type Revision = { orderId: string; revision: number };
type Command<Data> = TypedDocumentNode<{ result: object | null }, Data>;
export const SCHEDULE: Command<Revision & { windows: WindowRange[] }> = gql`
  mutation PublishWindows($orderId: ID!, $revision: Int!, $windows: [DeliveryWindowInput!]!) {
    result: setDeliveryWindows(orderId: $orderId, revision: $revision, windows: $windows) { revision }
  }
`;
export const RECORD: Command<Revision & { carrier: string; trackingNumber: string; stage: string }> = gql`
  mutation RecordParcelStage($orderId: ID!, $revision: Int!, $carrier: String!, $trackingNumber: String!, $stage: String!) {
    result: recordParcelStage(orderId: $orderId, revision: $revision, carrier: $carrier, trackingNumber: $trackingNumber, stage: $stage) { revision }
  }
`;
export const RECEIVE: Command<{ replacementOrderId: string }> = gql`
  mutation ReceiveExchangeReturn($replacementOrderId: ID!) {
    result: receiveExchangeReturn(replacementOrderId: $replacementOrderId) { status }
  }
`;
export const TRANSITION: Command<{ orderId: string; orderStatus: "SHIPPED" | "DELIVERED"; paymentStatus: string }> = gql`
  mutation ConfirmFulfilment($orderId: ID!, $orderStatus: OrderStatus!, $paymentStatus: PaymentStatus!) {
    result: updateOrderStatus(orderId: $orderId, orderStatus: $orderStatus, paymentStatus: $paymentStatus) { id orderStatus }
  }
`;
