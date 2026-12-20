import type { NextRouter } from "next/router";

export const CHECKOUT_RECOVERY_KEY = "highstyle:active-checkout";
export const validId = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{24}$/i.test(value);
type RecoveryStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type CheckoutStatus = {
  paymentStatus: string;
  inventoryStatus: string | null;
  orderStatus?: string;
};

// A browser reference is a navigation hint. Only the authenticated server
// response determines reservation state and cancellation eligibility.
export function readCheckoutRecovery(storage: RecoveryStorage, customerId?: string | null): string | null {
  if (!validId(customerId)) return null;
  try {
    const saved: unknown = JSON.parse(storage.getItem(CHECKOUT_RECOVERY_KEY) ?? "null");
    if (!saved || typeof saved !== "object" || !("customerId" in saved) || saved.customerId !== customerId) return null;
    return "orderId" in saved && validId(saved.orderId) ? saved.orderId : null;
  } catch { return null; }
}

export function writeCheckoutRecovery(storage: RecoveryStorage, customerId: string, orderId: string) {
  if (!validId(customerId) || !validId(orderId)) return false;
  try {
    storage.setItem(CHECKOUT_RECOVERY_KEY, JSON.stringify({ customerId, orderId }));
    return true;
  } catch { return false; }
}

export function clearCheckoutRecovery(storage: RecoveryStorage, customerId?: string | null, orderId?: string | null) {
  if (!validId(orderId) || readCheckoutRecovery(storage, customerId) !== orderId) return;
  try { storage.removeItem(CHECKOUT_RECOVERY_KEY); } catch { /* Storage can be disabled. */ }
}

export function hasReservedCheckout(order?: CheckoutStatus | null) {
  return order?.paymentStatus === "PENDING" && order.inventoryStatus === "RESERVED" && order.orderStatus !== "CANCELED";
}

export async function persistCheckout(router: NextRouter, customerId: string, orderId: string) {
  if (!validId(customerId) || !validId(orderId)) throw new Error("Invalid checkout reference");
  try { writeCheckoutRecovery(window.sessionStorage, customerId, orderId); } catch { /* History works without storage. */ }
  await router.replace({ pathname: router.pathname, query: { ...router.query, checkout_order: orderId } },
    undefined, { shallow: true, scroll: false });
}
