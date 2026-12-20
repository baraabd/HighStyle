import type { OrderStatus, PaymentStatus } from "./commerceContracts";

export type Preferences = {
  recommendations: boolean;
  personalizedAds: boolean;
  deliveryUpdates: boolean;
};

export type PurchaseLine = {
  id: string | null;
  title: string;
  quantity: number;
  variant: string;
  totalMinor: number | null;
  warrantyReminder: string | null;
};

export type Purchase = {
  id: string;
  createdAt: string;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  total: number | null;
  currency: string;
  refundedMinor: number;
  items: PurchaseLine[];
  gulf: boolean;
  returnStatus: string | null;
  receivedAt: string | null;
};

export type Purchases = { purchases: Purchase[]; next: string | null };
export type Suggestion = { id: string; title: string };
