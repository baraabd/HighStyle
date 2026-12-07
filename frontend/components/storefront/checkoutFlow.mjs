export const CHECKOUT_STEPS = Object.freeze(["orderReview", "delivery", "payment", "confirmation"]);
export const ADDRESS_FIELDS = Object.freeze(["street", "city", "state", "postalCode", "country"]);

export function completeDeliveryAddress(address) {
  return ADDRESS_FIELDS.every(key => typeof address?.[key] === "string" && address[key].trim().length > 0 && address[key].length <= 200);
}

export function nextCheckoutStep(current, { hasItems = false, address = {}, blocked = false } = {}) {
  if (!Number.isSafeInteger(current) || current < 1 || current > 3 || blocked || !hasItems) return current;
  if (current === 1) return 2;
  if (current === 2) return completeDeliveryAddress(address) ? 3 : 2;
  return 3;
}

export function checkoutProgress(current) {
  return CHECKOUT_STEPS.map((key, index) => ({ key, number: index + 1, active: index + 1 === current, complete: index + 1 < current }));
}
