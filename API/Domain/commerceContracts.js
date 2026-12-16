"use strict";
// @ts-check

/** @typedef {"PHYSICAL" | "DIGITAL"} ProductType */
/** @typedef {"UNRESERVED" | "RESERVED" | "COMMITTED" | "RELEASED"} InventoryStatus */
/** @typedef {"PENDING" | "PAID" | "FAILED" | "CASH_ON_DELIVERY" | "PARTIALLY_REFUNDED" | "REFUNDED"} PaymentStatus */
/** @typedef {"PENDING" | "SUCCESSFUL" | "FAILED" | "PARTIALLY_REFUNDED" | "REFUNDED"} TransactionStatus */
/** @typedef {"PENDING" | "SHIPPED" | "DELIVERED" | "COMPLETED" | "CANCELED"} OrderStatus */

/** @type {readonly ProductType[]} */
const PRODUCT_TYPES = Object.freeze(["PHYSICAL", "DIGITAL"]);
/** @type {readonly InventoryStatus[]} */
const INVENTORY_STATUSES = Object.freeze(["UNRESERVED", "RESERVED", "COMMITTED", "RELEASED"]);
/** @type {readonly PaymentStatus[]} */
const PAYMENT_STATUSES = Object.freeze(["PENDING", "PAID", "FAILED", "CASH_ON_DELIVERY", "PARTIALLY_REFUNDED", "REFUNDED"]);
/** @type {readonly TransactionStatus[]} */
const TRANSACTION_STATUSES = Object.freeze(["PENDING", "SUCCESSFUL", "FAILED", "PARTIALLY_REFUNDED", "REFUNDED"]);
/** @type {readonly OrderStatus[]} */
const ORDER_STATUSES = Object.freeze(["PENDING", "SHIPPED", "DELIVERED", "COMPLETED", "CANCELED"]);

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

module.exports = {
  PRODUCT_TYPES, INVENTORY_STATUSES, PAYMENT_STATUSES, TRANSACTION_STATUSES,
  ORDER_STATUSES, ORDER_TRANSITIONS, isOrderStatus, canTransitionOrder,
};
