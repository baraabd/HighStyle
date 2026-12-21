import { gql, type TypedDocumentNode } from "@apollo/client";
import type { Reason } from "../account/returnDetails";
import type { ReturnOrder } from "./returns";

type Request = {
  orderId: string;
  lineIndex: number;
  quantity: number;
  reason: Reason;
  note: string;
  evidence: string[];
};

export type Claim = Pick<Request, "lineIndex" | "quantity" | "reason"> & {
  id: string;
  status: "REQUESTED" | "REJECTED" | "REFUND_PENDING" | "REFUNDED";
  refundMinor: number;
  reviewNote: string | null;
  createdAt: string;
};

export const RETURN_HISTORY: TypedDocumentNode<
  { GetMyOrder: ReturnOrder[] | null; myCjReturns: Claim[] },
  { customerId: string; orderId: string }
> = gql`
  query CustomerCjReturns($customerId: ID!, $orderId: ID!) {
    GetMyOrder(customerId: $customerId, orderId: $orderId) {
      id isCjSandbox cjReturnUntil paymentStatus orderStatus
      products { cjCountryCode title quantity color size unitAmountMinor }
    }
    myCjReturns(orderId: $orderId) {
      id lineIndex quantity reason status refundMinor reviewNote createdAt
    }
  }`;

export const REQUEST_RETURN: TypedDocumentNode<
  { requestCjReturn: { id: string } }, { input: Request }
> = gql`
  mutation RequestCjReturn($input: CjReturnInput!) {
    requestCjReturn(input: $input) { id }
  }`;
