"use strict";
// @ts-check

/** Persisted values are compatibility contracts, never translated labels. */
const PRODUCT_TYPES = Object.freeze(/** @type {const} */ (["PHYSICAL", "DIGITAL"]));
const PRODUCT_STATUSES = Object.freeze(/** @type {const} */ (["Available", "Unavailable"]));
const LICENSE_TYPES = Object.freeze(/** @type {const} */ (["single_use", "multi_use", "lifetime"]));
const INVENTORY_STATUSES = Object.freeze(/** @type {const} */ (["UNRESERVED", "RESERVED", "COMMITTED", "RELEASED"]));
const PAYMENT_STATUSES = Object.freeze(/** @type {const} */ (["PENDING", "PAID", "FAILED", "CASH_ON_DELIVERY", "PARTIALLY_REFUNDED", "REFUNDED"]));
const TRANSACTION_STATUSES = Object.freeze(/** @type {const} */ (["PENDING", "SUCCESSFUL", "FAILED", "PARTIALLY_REFUNDED", "REFUNDED"]));
const ORDER_STATUSES = Object.freeze(/** @type {const} */ (["PENDING", "SHIPPED", "DELIVERED", "COMPLETED", "CANCELED"]));

/** @typedef {typeof PRODUCT_TYPES[number]} ProductType */
/** @typedef {typeof PRODUCT_STATUSES[number]} ProductStatus */
/** @typedef {typeof LICENSE_TYPES[number]} LicenseType */
/** @typedef {typeof INVENTORY_STATUSES[number]} InventoryStatus */
/** @typedef {typeof PAYMENT_STATUSES[number]} PaymentStatus */
/** @typedef {typeof TRANSACTION_STATUSES[number]} TransactionStatus */
/** @typedef {typeof ORDER_STATUSES[number]} OrderStatus */

/** @type {Readonly<Record<OrderStatus, readonly OrderStatus[]>>} */
const ORDER_TRANSITIONS = Object.freeze({
  PENDING: Object.freeze(/** @type {OrderStatus[]} */ (["SHIPPED", "CANCELED"])),
  SHIPPED: Object.freeze(/** @type {OrderStatus[]} */ (["DELIVERED"])),
  DELIVERED: Object.freeze(/** @type {OrderStatus[]} */ (["COMPLETED"])),
  COMPLETED: Object.freeze([]),
  CANCELED: Object.freeze([]),
});

/** @param {unknown} value @returns {value is OrderStatus} */
function isOrderStatus(value) {
  return typeof value === "string" && ORDER_STATUSES.some(status => status === value);
}

/**
 * Validates only fulfillment ordering. Payment, ownership and inventory guards
 * remain mandatory in the caller, including for idempotent same-state requests.
 * @param {unknown} from
 * @param {unknown} to
 * @returns {boolean}
 */
function canTransitionOrder(from, to) {
  return isOrderStatus(from) && isOrderStatus(to) &&
    (from === to || ORDER_TRANSITIONS[from].includes(to));
}

module.exports = Object.freeze({
  PRODUCT_TYPES, PRODUCT_STATUSES, LICENSE_TYPES, INVENTORY_STATUSES,
  PAYMENT_STATUSES, TRANSACTION_STATUSES,
  ORDER_STATUSES, ORDER_TRANSITIONS, isOrderStatus, canTransitionOrder,
});
