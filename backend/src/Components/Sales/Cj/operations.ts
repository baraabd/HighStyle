import { gql, type TypedDocumentNode } from "@apollo/client";
import type { Translate } from "../Gulf/format";

type Run = {
  id: string;
  status: string;
  country: string;
  keyword: string | null;
  count: number;
  page: number;
  variants: number;
  totalPages: number | null;
  errorCode: string | null;
  updatedAt: string;
};

export type CjOrder = {
  orderId: string;
  cjOrderId: string | null;
  status: string;
  pendingAction: string | null;
  trackingNumber: string | null;
  carrier: string | null;
  updatedAt: string;
};

type Attempt = {
  id: string;
  orderId: string;
  status: string;
  attemptNo: number;
  errorCode: string | null;
  durationMs: number | null;
  createdAt: string;
};

export type Overview = {
  revision: number;
  paused: boolean;
  reason: string | null;
  active: number;
  queued: number;
  delayed: number;
  failed: number;
  runs: Run[];
  orders: CjOrder[];
  attempts: Attempt[];
};

export type CjReturn = {
  id: string;
  orderId: string;
  lineIndex: number;
  quantity: number;
  title: string;
  reason: string;
  note: string | null;
  reviewNote: string | null;
  evidence: string[];
  status: string;
  refundMinor: number;
  supplierReview: boolean;
  createdAt: string;
};

export const OVERVIEW: TypedDocumentNode<{ cjOperations: Overview }, Record<string, never>> = gql`
  query CjOperations {
    cjOperations {
      revision paused reason queued active delayed failed
      runs { id status country keyword count page variants totalPages errorCode updatedAt }
      orders { orderId cjOrderId status pendingAction trackingNumber carrier updatedAt }
      attempts { id orderId status attemptNo errorCode durationMs createdAt }
    }
  }
`;

export const RETURNS: TypedDocumentNode<{ cjReturns: CjReturn[] }, { page: number; limit: number }> = gql`
  query CjReturns($page: Int!, $limit: Int!) {
    cjReturns(page: $page, limit: $limit) {
      id orderId lineIndex quantity title reason note reviewNote evidence status refundMinor supplierReview createdAt
    }
  }
`;

export type Decision = "APPROVE" | "REJECT";
type Command = {
  sync: { country: string; keyword: string; page: number; trending: boolean; markupBps: number };
  pause: { revision: number; paused: boolean; reason: string };
  simulate: { expectedStatus: string; orderId: string; action: "PAY" | "ADVANCE" | "TRACK"; trackingNumber?: string };
  review: { input: { returnId: string; action: Decision; note?: string } };
};
export type Execute = <K extends keyof Command>(name: K, variables: Command[K]) => Promise<boolean>;
export type Panel = { locale: string; t: Translate; execute: Execute };
export const mutations = {
  sync: gql`
    mutation SyncCjCatalog($country: String!, $keyword: String!, $page: Int!, $trending: Boolean!, $markupBps: Int!) {
      result: syncCjCatalog(country: $country, keyword: $keyword, page: $page, trending: $trending, markupBps: $markupBps)
    }
  `,
  pause: gql`
    mutation SetCjPause($revision: Int!, $paused: Boolean!, $reason: String!) {
      result: setCjPause(revision: $revision, paused: $paused, reason: $reason)
    }
  `,
  simulate: gql`
    mutation SimulateCjOrder($expectedStatus: String!, $orderId: ID!, $action: String!, $trackingNumber: String) {
      result: simulateCjOrder(expectedStatus: $expectedStatus, orderId: $orderId, action: $action, trackingNumber: $trackingNumber)
    }
  `,
  review: gql`
    mutation ReviewCjReturn($input: CjReturnReviewInput!) {
      result: reviewCjReturn(input: $input) { id status }
    }
  `,
};
