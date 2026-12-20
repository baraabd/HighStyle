/**
 * Pure availability calculation: no database imports or side effects. An invalid
 * stored quantity never becomes sellable inventory.
 */
export function availableQuantity(product?: { stockQuantity?: unknown; reservedQuantity?: unknown } | null): number {
  const onHand = product?.stockQuantity;
  const held = product?.reservedQuantity ?? 0;
  if (typeof onHand !== "number" || typeof held !== "number" ||
      !Number.isSafeInteger(onHand) || !Number.isSafeInteger(held) || held < 0 || onHand < held) return 0;
  return onHand - held;
}
