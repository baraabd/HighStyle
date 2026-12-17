import { gql, type TypedDocumentNode } from "@apollo/client";
import type { Country, Installment } from "./presentation";

type Currency = { currency: string; scale: number };
export type Item = Currency & {
  id: string;
  title: string;
  SKU: string;
  sizes: string[];
  colors: string[];
  images: string[];
  description: string | null;
  availableQuantity: number;
  returnable: boolean;
  unitMinor: number;
};
export type Quote = Currency & {
  key: string;
  carrier: string;
  daysMin: number;
  daysMax: number;
  terms: string;
  unitMinor: number;
  shippingMinor: number;
  taxMinor: number;
  dutyMinor: number;
  totalMinor: number;
  payable: boolean;
  methods: string[];
  customsNote: string | null;
};

type Selection = { productId: string; country: Country; quantity: number };
export type Delivery = {
  firstName: string;
  lastName: string;
  phone: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
  shortAddress?: string;
};
type Checkout = Selection & Delivery & { requestKey: string; quoteKey: string; locale: string; paymentMethod?: Installment };
type Confirmation = { order: string | null; paymentIntentClientSecret: string | null };

export const CATALOG: TypedDocumentNode<{ gulfCatalog: Item[] }, { country: Country; page: number; limit: number }> = gql`
  query GulfCollection($country: String!, $page: Int!, $limit: Int!) {
    gulfCatalog(country: $country, page: $page, limit: $limit) {
      id title SKU sizes colors images description availableQuantity returnable currency scale unitMinor
    }
  }
`;
export const QUOTES: TypedDocumentNode<{ gulfQuotes: Quote[] }, Selection> = gql`
  query GulfShippingOptions($productId: ID!, $country: String!, $quantity: Int!) {
    gulfQuotes(productId: $productId, country: $country, quantity: $quantity) {
      key currency carrier daysMin daysMax terms unitMinor shippingMinor taxMinor dutyMinor
      totalMinor scale payable methods customsNote
    }
  }
`;
export const START: TypedDocumentNode<{ startGulfCheckout: Confirmation }, { input: Checkout }> = gql`
  mutation GulfPayment($input: GulfCheckoutInput!) {
    startGulfCheckout(input: $input) { order paymentIntentClientSecret }
  }
`;

export type Shipment = {
  carrier: string;
  trackingNumber: string;
  trackingUrl: string | null;
  status: string;
  labelCreatedAt: string | null;
  pickedUpAt: string | null;
  inTransitAt: string | null;
  customsClearanceAt: string | null;
  outForDeliveryAt: string | null;
  deliveredAt: string | null;
  exceptionAt: string | null;
};
export type ReturnDetails = {
  status: string;
  quantity: number;
  rma: string | null;
  address: string | null;
  labelUrl: string | null;
  deductionMinor: number | null;
  refundMinor: number | null;
  reviewNote: string | null;
  carrier: string | null;
  trackingNumber: string | null;
  deadline: string;
};
export type Journey = Currency & {
  orderId: string;
  paymentStatus: string;
  quantity: number;
  deliveredAt: string | null;
  returnDeadline: string | null;
  returnable: boolean;
  shipments: Shipment[];
  returnRequest: ReturnDetails | null;
};
export const JOURNEY: TypedDocumentNode<{ gulfJourney: Journey | null }, { orderId: string }> = gql`
  query MyGulfJourney($orderId: ID!) {
    gulfJourney(orderId: $orderId) {
      orderId paymentStatus quantity currency scale deliveredAt returnDeadline returnable
      shipments {
        carrier trackingNumber trackingUrl status labelCreatedAt pickedUpAt inTransitAt
        customsClearanceAt outForDeliveryAt deliveredAt exceptionAt
      }
      returnRequest {
        status quantity rma address labelUrl deductionMinor refundMinor reviewNote carrier trackingNumber deadline
      }
    }
  }
`;
type Request = {
  orderId: string;
  reason: "SIZE" | "CHANGE" | "DEFECT" | "WRONG";
  quantity: number;
  unused: boolean;
  tags: boolean;
  packaging: boolean;
  note?: string;
  evidence?: string[];
};
type Dispatch = { orderId: string; carrier: "DHL" | "FEDEX" | "UPS"; trackingNumber: string };
export const REQUEST: TypedDocumentNode<{ requestGulfReturn: { status: string } }, { input: Request }> = gql`
  mutation StartGulfReturn($input: GulfReturnInput!) {
    requestGulfReturn(input: $input) { status }
  }
`;
export const SHIP: TypedDocumentNode<{ shipGulfReturn: { status: string } }, { input: Dispatch }> = gql`
  mutation RegisterGulfReturn($input: GulfShipInput!) {
    shipGulfReturn(input: $input) { status }
  }
`;
