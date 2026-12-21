import type { Order, OrderItem } from "../../GraphQL/Queries/orderQueries";

export type ReturnLine = Pick<OrderItem, "title" | "size" | "color" | "cjCountryCode" | "quantity" | "unitAmountMinor">;
export type ReturnOrder = Pick<Order, "id" | "isCjSandbox" | "orderStatus" | "paymentStatus"> & {
  cjReturnUntil: string | null;
  products: ReturnLine[];
};

export function returnWindow(order: Omit<ReturnOrder, "id" | "products">, now: number) {
  if (!order.isCjSandbox || order.orderStatus === "CANCELED" ||
      !["PAID", "PARTIALLY_REFUNDED"].includes(order.paymentStatus)) return "unavailable";
  if (!["DELIVERED", "COMPLETED"].includes(order.orderStatus)) return "pendingDelivery";
  const until = Date.parse(order.cjReturnUntil ?? "");
  if (!Number.isFinite(until) || until > now + 14 * 86400000) return "unavailable";
  return until > now ? "open" : "expired";
}
