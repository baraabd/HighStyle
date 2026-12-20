import { gql, type TypedDocumentNode } from "@apollo/client";

type OrderKey = { orderId: string };
type LineKey = OrderKey & { lineId: string };
type Window = { id: string; start: string; end: string };
export type TrackingEvent = { stage: string; at: string };
export type Tracking = OrderKey & {
  revision: number;
  stage: string;
  updatedAt: string;
  isPhysical: boolean;
  canReschedule: boolean;
  events: TrackingEvent[];
  arrival: Window | null;
  slots: Window[];
  shipments: {
    carrier: string | null;
    trackingNumber: string | null;
    trackingUrl: string | null;
    status: string;
    updatedAt: string | null;
  }[];
};

export const TRACKING: TypedDocumentNode<{ orderTracking: Tracking }, OrderKey> = gql`
  query AccountTracking($orderId: ID!) {
    orderTracking(orderId: $orderId) {
      orderId revision stage updatedAt isPhysical canReschedule
      events { stage at }
      shipments { carrier trackingNumber trackingUrl status updatedAt }
      arrival { id start end }
      slots { id start end }
    }
  }`;
export const RESCHEDULE: TypedDocumentNode<{ rescheduleDelivery: { revision: number } },
  OrderKey & { slotId: string; revision: number }> = gql`
  mutation ChooseWindow($orderId: ID!, $slotId: ID!, $revision: Int!) {
    rescheduleDelivery(orderId: $orderId, slotId: $slotId, revision: $revision) { revision }
  }`;

export type ExchangeOption = {
  lineIndex: number;
  sizes: string[];
  colors: string[];
  deadline: string | null;
  eligible: boolean;
  reason: string | null;
  replacementOrderId: string | null;
  returnStatus: string | null;
};
type ExchangeInput = OrderKey & {
  lineIndex: number; size?: string; color?: string; unused: boolean; tags: boolean; packaging: boolean;
};
export const EXCHANGES: TypedDocumentNode<{ exchangeOptions: ExchangeOption[] }, OrderKey> = gql`
  query AccountExchange($orderId: ID!) {
    exchangeOptions(orderId: $orderId) {
      lineIndex sizes colors deadline eligible reason replacementOrderId returnStatus
    }
  }`;
export const REQUEST_EXCHANGE: TypedDocumentNode<{ requestInstantExchange: Pick<ExchangeOption, "replacementOrderId"> },
  { input: ExchangeInput }> = gql`
  mutation CustomerExchange($input: InstantExchangeInput!) {
    requestInstantExchange(input: $input) { replacementOrderId }
  }`;

export type Refill = LineKey & {
  productId: string; title: string; size: string; color: string; quantity: number;
};
export type RefillChoice = Omit<Refill, "orderId"> & { available: boolean; unitAmountMinor: number };
export type Plan = Refill & {
  id: string; intervalDays: number; nextAt: string; revision: number; lastResult: "IN_CART" | "UNAVAILABLE" | null;
};
export type PlanAction = "SKIP" | "DEFER" | "CANCEL";
export const REFILLS: TypedDocumentNode<{ replenishmentOptions: RefillChoice[] }, OrderKey> = gql`
  query Consumables($orderId: ID!) {
    replenishmentOptions(orderId: $orderId) { lineId productId title color size quantity available unitAmountMinor }
  }`;
export const PLANS: TypedDocumentNode<{ replenishmentPlans: Plan[] }, Record<string, never>> = gql`
  query CustomerPlans {
    replenishmentPlans { id orderId lineId productId title color size quantity intervalDays nextAt revision lastResult }
  }`;
export const REORDER: TypedDocumentNode<{ reorderItem: { id: string } }, LineKey> = gql`
  mutation BuyAgain($orderId: ID!, $lineId: ID!) { reorderItem(orderId: $orderId, lineId: $lineId) { id } }
`;
export const SUBSCRIBE: TypedDocumentNode<{ subscribeItem: { id: string } }, LineKey & { intervalDays: number }> = gql`
  mutation StartPlan($orderId: ID!, $lineId: ID!, $intervalDays: Int!) {
    subscribeItem(orderId: $orderId, lineId: $lineId, intervalDays: $intervalDays) { id }
  }`;
export const CHANGE_PLAN: TypedDocumentNode<{ changeReplenishment: { revision: number } },
  { id: string; revision: number; action: PlanAction }> = gql`
  mutation EditPlan($id: ID!, $revision: Int!, $action: ReplenishmentAction!) {
    changeReplenishment(id: $id, revision: $revision, action: $action) { revision }
  }`;

export type Invoice = {
  number: string; kind: "TAX_INVOICE" | "RECEIPT"; issuedAt: string; currency: string; scale: number;
  amountMinor: number; shippingMinor: number; dutyMinor: number; taxMinor: number | null;
  issuerName: string | null; issuerAddress: string | null; issuerTaxId: string | null;
  buyerName: string | null; buyerAddress: string | null; buyerEmail: string | null;
};
export type WalletItem = {
  lineId: string; productId: string | null; title: string; size: string | null; color: string | null;
  quantity: number; unitAmountMinor: number | null; totalAmountMinor: number | null;
  warrantyMonths: number | null; warrantyExpiresAt: string | null; hasManual: boolean;
};
export type Wallet = OrderKey & { invoice: Invoice | null; items: WalletItem[] };
export const WALLET: TypedDocumentNode<{ purchaseWallet: Wallet | null }, OrderKey> = gql`
  query CustomerWallet($orderId: ID!) {
    purchaseWallet(orderId: $orderId) {
      orderId
      invoice {
        number kind issuedAt currency scale amountMinor shippingMinor dutyMinor taxMinor
        issuerName issuerAddress issuerTaxId buyerName buyerAddress buyerEmail
      }
      items {
        lineId productId title size color quantity unitAmountMinor totalAmountMinor
        warrantyMonths warrantyExpiresAt hasManual
      }
    }
  }`;
export const MANUAL: TypedDocumentNode<{ purchaseManual: string }, LineKey> = gql`
  query CustomerManual($orderId: ID!, $lineId: ID!) { purchaseManual(orderId: $orderId, lineId: $lineId) }
`;
