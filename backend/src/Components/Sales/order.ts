export type SalesOrder = {
  id: string;
  user: { firstname: string | null; lastname: string | null; email: string };
  products: { productId: string; productType: string; quantity: number }[];
  finalTotal: number;
  currency: string | null;
  isGulf: boolean;
  isCjSandbox: boolean;
  exchange: { status: string } | null;
  paymentStatus: string;
  orderStatus: string;
  shippingAddress: { city: string; country: string; postalCode: string; state: string; street: string } | null;
  createdAt: string;
  updatedAt: string;
};

export type OrderList = {
  getAllOrders: { totalCount: number; orders: SalesOrder[] };
};
