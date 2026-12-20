/** Persisted values are compatibility contracts, never translated labels. */
export const PRODUCT_TYPES = Object.freeze(["PHYSICAL", "DIGITAL"] as const);
export const PRODUCT_STATUSES = Object.freeze(["Available", "Unavailable"] as const);
export const LICENSE_TYPES = Object.freeze(["single_use", "multi_use", "lifetime"] as const);
export const INVENTORY_STATUSES = Object.freeze(["UNRESERVED", "RESERVED", "COMMITTED", "RELEASED"] as const);
export const PAYMENT_STATUSES = Object.freeze(["PENDING", "PAID", "FAILED", "CASH_ON_DELIVERY", "PARTIALLY_REFUNDED", "REFUNDED"] as const);
export const TRANSACTION_STATUSES = Object.freeze(["PENDING", "SUCCESSFUL", "FAILED", "PARTIALLY_REFUNDED", "REFUNDED"] as const);
export const ORDER_STATUSES = Object.freeze(["PENDING", "SHIPPED", "DELIVERED", "COMPLETED", "CANCELED"] as const);

export type ProductType = typeof PRODUCT_TYPES[number];
export type ProductStatus = typeof PRODUCT_STATUSES[number];
export type LicenseType = typeof LICENSE_TYPES[number];
export type InventoryStatus = typeof INVENTORY_STATUSES[number];
export type PaymentStatus = typeof PAYMENT_STATUSES[number];
export type TransactionStatus = typeof TRANSACTION_STATUSES[number];
export type OrderStatus = typeof ORDER_STATUSES[number];

export const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = Object.freeze({
  PENDING: Object.freeze(["SHIPPED", "CANCELED"] as const),
  SHIPPED: Object.freeze(["DELIVERED"] as const),
  DELIVERED: Object.freeze(["COMPLETED"] as const),
  COMPLETED: Object.freeze([]),
  CANCELED: Object.freeze([]),
});

export function isOrderStatus(value: unknown): value is OrderStatus {
  return typeof value === "string" && ORDER_STATUSES.some(status => status === value);
}

/**
 * Validates only fulfillment ordering. Payment, ownership and inventory guards
 * remain mandatory in the caller, including for idempotent same-state requests.
 */
export function canTransitionOrder(from: unknown, to: unknown): boolean {
  return isOrderStatus(from) && isOrderStatus(to) &&
    (from === to || ORDER_TRANSITIONS[from].includes(to));
}

Object.freeze(exports);
