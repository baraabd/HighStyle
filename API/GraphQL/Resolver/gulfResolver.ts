import CustomError = require("../../Utilities/CustomError");
import type { GulfResolver } from "../../Gulf/resolver";
import type { Identity } from "../../Security/access";

const iso = (...fields: string[]) => Object.fromEntries(fields.map(field => [field, (row: Record<string, Date | null | undefined>) => row[field]?.toISOString()]));

function handlers(...names: (keyof GulfResolver)[]) {
  return Object.fromEntries(names.map(name => [name, async (_: unknown, args: unknown, identity: Identity) => {
    if (process.env.GULF_ENABLED !== "true") throw new CustomError("Gulf commerce is disabled", 503);
    const { services } = await import("../../Gulf/index.js");
    const api = await services();
    return api.resolve(name, args, identity);
  }]));
}

export = {
  Order: { isGulf: (row: { bgOrderId?: number }) => Boolean(row.bgOrderId) },
  GulfSyncRun: iso("createdAt", "updatedAt"),
  GulfJourney: iso("createdAt", "deliveredAt", "returnDeadline"),
  GulfReturn: iso("deadline", "createdAt"),
  GulfShipment: iso("labelCreatedAt", "pickedUpAt", "inTransitAt", "customsClearanceAt", "outForDeliveryAt", "deliveredAt", "exceptionAt", "updatedAt"),
  Query: handlers("gulfCatalog", "gulfQuotes", "gulfJourney", "gulfSyncRuns", "gulfOperations"),
  Mutation: handlers("startGulfCheckout", "requestGulfReturn", "shipGulfReturn", "reviewGulfReturn",
    "syncGulfCatalog", "retryGulfDispatch", "reconcileGulfDispatch", "pollGulfTracking", "uploadGulfLabel"),
};
