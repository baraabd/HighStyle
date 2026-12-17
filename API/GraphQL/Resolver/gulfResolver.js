"use strict";
const CustomError = require("../../Utilities/CustomError");
const iso = (...fields) => Object.fromEntries(fields.map(field => [field, row => row[field]?.toISOString()]));

function handlers(...names) {
  return Object.fromEntries(names.map(name => [name, async (_, args, identity) => {
    if (process.env.GULF_ENABLED !== "true") throw new CustomError("Gulf commerce is disabled", 503);
    const api = await require("../../Gulf-build").services();
    return api.resolve(name, args, identity);
  }]));
}

module.exports = {
  Order: { isGulf: row => Boolean(row.bgOrderId) },
  GulfSyncRun: iso("createdAt", "updatedAt"),
  GulfJourney: iso("createdAt", "deliveredAt", "returnDeadline"),
  GulfReturn: iso("deadline", "createdAt"),
  GulfShipment: iso("labelCreatedAt", "pickedUpAt", "inTransitAt", "customsClearanceAt", "outForDeliveryAt", "deliveredAt", "exceptionAt", "updatedAt"),
  Query: handlers("gulfCatalog", "gulfQuotes", "gulfJourney", "gulfSyncRuns", "gulfOperations"),
  Mutation: handlers("startGulfCheckout", "requestGulfReturn", "shipGulfReturn", "reviewGulfReturn",
    "syncGulfCatalog", "retryGulfDispatch", "reconcileGulfDispatch", "pollGulfTracking", "uploadGulfLabel"),
};
