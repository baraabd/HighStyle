import { gql } from "@apollo/client";

export const OPERATIONS = gql`
  query GulfOperations($page: Int!, $limit: Int!) {
    gulfSyncRuns { id source status count errorCode createdAt updatedAt }
    gulfOperations(page: $page, limit: $limit) {
      orderId bgOrderId externalOrderId createdAt paymentStatus orderStatus reconciliationPending
      dispatchStatus dispatchError dispatchAttempts dispatchLog trackingError labelStatus canUploadLabel canDispatch
      supplierStatus invoice hsCode country carrier amountMinor shippingMinor
      refundedAmountMinor scale currency quantity title deliveredAt returnDeadline
      shipments { carrier trackingNumber trackingUrl status updatedAt }
      returnRequest {
        status reason quantity note evidence rma address labelUrl deductionMinor
        refundMinor reviewNote carrier trackingNumber deadline refundId
      }
    }
  }
`;

export type Shipment = {
  carrier: string;
  trackingNumber: string;
  trackingUrl: string | null;
  status: string;
  updatedAt: string | null;
};

export type ReturnRequest = {
  status: string;
  reason: string;
  quantity: number;
  note: string | null;
  evidence: string[] | null;
  rma: string | null;
  address: string | null;
  labelUrl: string | null;
  deductionMinor: number | null;
  refundMinor: number | null;
  reviewNote: string | null;
  carrier: string | null;
  trackingNumber: string | null;
  deadline: string;
  refundId: string | null;
};

export type Journey = {
  orderId: string;
  bgOrderId: string | null;
  externalOrderId: string | null;
  createdAt: string;
  paymentStatus: string;
  reconciliationPending: boolean | null;
  orderStatus: string;
  dispatchStatus: string;
  dispatchError: string | null;
  dispatchAttempts: number | null;
  dispatchLog: string[] | null;
  trackingError: string | null;
  labelStatus: string | null;
  canUploadLabel: boolean;
  canDispatch: boolean;
  supplierStatus: string | null;
  invoice: string | null;
  hsCode: string | null;
  country: string;
  carrier: string;
  amountMinor: number;
  shippingMinor: number;
  refundedAmountMinor: number;
  scale: number;
  currency: string;
  quantity: number;
  title: string;
  deliveredAt: string | null;
  returnDeadline: string | null;
  shipments: Shipment[];
  returnRequest: ReturnRequest | null;
};

export type SyncRun = {
  id: string;
  source: string;
  status: string;
  count: number;
  errorCode: string | null;
  createdAt: string | null;
  updatedAt: string | null;
};

export type Operations = { gulfOperations: Journey[]; gulfSyncRuns: SyncRun[] };

export const mutations = {
  syncGulfCatalog: gql`
    mutation SyncGulfCatalog { syncGulfCatalog { id status count } }
  `,
  retryGulfDispatch: gql`
    mutation RetryGulfDispatch($orderId: ID!) { retryGulfDispatch(orderId: $orderId) }
  `,
  reconcileGulfDispatch: gql`
    mutation ReconcileGulfDispatch($orderId: ID!, $externalOrderId: Int!) {
      reconcileGulfDispatch(orderId: $orderId, externalOrderId: $externalOrderId)
    }
  `,
  pollGulfTracking: gql`
    mutation PollGulfTracking($orderId: ID!) { pollGulfTracking(orderId: $orderId) }
  `,
  uploadGulfLabel: gql`
    mutation UploadGulfLabel($orderId: ID!, $carrier: String!, $trackingNumber: String!, $pdfBase64: String!) {
      uploadGulfLabel(orderId: $orderId, trackingNumber: $trackingNumber, carrier: $carrier, pdfBase64: $pdfBase64)
    }
  `,
  reviewGulfReturn: gql`
    mutation ReviewGulfReturn($input: GulfReviewInput!) {
      reviewGulfReturn(input: $input) { status }
    }
  `,
};

export type Decision =
  | { action: "APPROVE"; rma: string; address: string; deductionMinor: number; labelUrl?: string; note?: string }
  | { action: "REJECT"; note: string }
  | { action: "VERIFY" | "RECEIVE" | "INSPECT" | "RETRY" | "CONFIRM" };

type Commands = {
  syncGulfCatalog: Record<string, never>;
  retryGulfDispatch: { orderId: string };
  reconcileGulfDispatch: { orderId: string; externalOrderId: number };
  pollGulfTracking: { orderId: string };
  uploadGulfLabel: { orderId: string; carrier: string; trackingNumber: string; pdfBase64: string };
  reviewGulfReturn: { input: Decision & { orderId: string } };
};
export type Execute = <K extends keyof Commands>(name: K, variables: Commands[K]) => Promise<void>;
