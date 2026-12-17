/** Fields selected by both Gulf clients. Staff evidence and internal IDs stay in the admin selection. */
export type Currency = { currency: string; scale: number };

export type Parcel = {
  carrier: string;
  trackingNumber: string;
  trackingUrl: string | null;
  status: string;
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

export type OrderJourney<S extends Parcel, R extends ReturnDetails> = Currency & {
  orderId: string;
  paymentStatus: string;
  quantity: number;
  deliveredAt: string | null;
  returnDeadline: string | null;
  shipments: S[];
  returnRequest: R | null;
};
