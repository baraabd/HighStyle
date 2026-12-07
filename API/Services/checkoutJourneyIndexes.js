"use strict";
const CheckoutJourney = require("../Model/checkoutJourneyModel");

/** Enforce retention/deduplication at the database, not just at schema declaration. */
async function ensureCheckoutJourneyIndexes(Model = CheckoutJourney) {
  // Idempotent. Explicitly creates indexes even when Mongoose autoIndex is disabled.
  await Model.createIndexes();
  const actual = await Model.collection.indexes();
  const exact = (index, keys) => Object.keys(index.key || {}).length === keys.length &&
    keys.every(([field, order]) => index.key[field] === order);
  const ttl = actual.some(index =>
    exact(index, [["expiresAt", 1]]) && index.expireAfterSeconds === 0);
  const unique = actual.some(index =>
    index.unique === true && exact(index, [["customer", 1], ["stage", 1], ["day", 1]]));
  if (!ttl || !unique) throw new Error("Mandatory checkout journey TTL or uniqueness index is missing");
  return { ttl: true, unique: true };
}

module.exports = { ensureCheckoutJourneyIndexes };
