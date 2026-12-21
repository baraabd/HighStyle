import type { Address, Order } from "../../GraphQL/Queries/orderQueries";

// The API decides whether to accept an edit. A missing deadline never makes
// historical, unconfirmed or already dispatched orders editable in the UI.
export function remainingSeconds(order: Order, now: number): number {
  if (order.isGulf || order.isCjSandbox || order.paymentStatus !== "PAID" || order.orderStatus !== "PENDING" ||
      order.inventoryStatus !== "COMMITTED" || order.cancellationRequestedAt ||
      !order.editUntil || order.currency?.toUpperCase() !== "USD") return 0;
  const remaining = Date.parse(order.editUntil) - now;
  return Number.isFinite(remaining) && remaining > 0 ? Math.ceil(remaining / 1000) : 0;
}

export function remainingTime(seconds: number) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return pad(Math.floor(seconds / 60)) + ":" + pad(seconds % 60);
}

// Do not send Apollo response metadata or any unrelated persisted fields.
export function editableAddress({ street, city, state, postalCode, country, unit }: Address): Address {
  return { street, city, state, postalCode, country, unit: unit ?? "" };
}

export function claimToken(fragment: string) {
  return /^#[a-f0-9]{64}$/.test(fragment) ? fragment.slice(1) : null;
}
