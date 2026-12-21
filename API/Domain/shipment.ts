import CustomError = require("../Utilities/CustomError");
import { z } from "zod";

export const carrier = z.enum(["DHL", "FEDEX", "UPS"]);
export const trackingPattern = /^[A-Z0-9-]{5,48}$/;
export const tracking = z.string().trim().toUpperCase().regex(trackingPattern);

export const stamps = {
  LABEL_CREATED: 'labelCreatedAt', PICKED_UP: 'pickedUpAt', IN_TRANSIT: 'inTransitAt',
  CUSTOMS_CLEARANCE: 'customsClearanceAt', OUT_FOR_DELIVERY: 'outForDeliveryAt',
  DELIVERED: 'deliveredAt', EXCEPTION: 'exceptionAt',
} as const;
export type Status = keyof typeof stamps;
export const shipmentStages = Object.keys(stamps) as Status[];
const sequence = shipmentStages.filter(item => item !== "EXCEPTION");
// Sandbox parcels have no public carrier link. Do not admit "CJ" into
// the independent Gulf or staff-entered carrier allowlist above.
export const storedCarriers = [...carrier.options, "CJ"] as const;
type Carrier = typeof storedCarriers[number];
export type Parcel = {
  trackingNumber: string; trackingUrl: string; carrier: Carrier;
  quantity: number; status: Status;
};
export type Shipment = Parcel & { observation: number } &
  Partial<Record<(typeof stamps)[Status], Date>>;

// Retain the high-water mark across exceptions. Never invent skipped milestones.
export function canObserve(previous: Shipment | null, status: Status) {
  if (!previous) return true;
  if (previous.status === "DELIVERED" || previous.status === status) return false;
  return status === "EXCEPTION" ||
    !sequence.slice(sequence.indexOf(status) + 1).some(step => previous[stamps[step]]);
}

export function advanceShipment(previous: Shipment | null, parcel: Parcel, now: Date): Shipment | null {
  if (previous && previous.quantity !== parcel.quantity) {
    throw new CustomError("Supplier changed parcel quantity", 409);
  }
  if (!canObserve(previous, parcel.status)) return null;
  return { ...parcel, observation: (previous?.observation ?? 0) + 1, [stamps[parcel.status]]: now };
}
