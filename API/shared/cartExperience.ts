/** Only opaque group numbers leave the API. Zero denotes digital delivery. */
export type BagLine = {
  _id: string;
  ProductID: string;
  quantity: number;
  price: number;
  totalAmount: number;
  title: string;
  image: string | null;
  color: string | null;
  size: string | null;
  fulfillmentGroup: number | null;
};

export type BagSnapshot = {
  arrivals?: import("./catalogDiscovery.js").Arrival[];
  id: string;
  revision: number;
  products: BagLine[];
  totalAmount: number;
  quoteKey: string | null;
  offer: { code: string; discountMinor: number } | null;
};

export type BagDraft = {
  cartId: string;
  revision: number;
  changes: { lineId: string; quantity: number }[];
};
