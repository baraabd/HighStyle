import { randomUUID } from "node:crypto";
import { z } from "zod";
import CustomError = require("../Utilities/CustomError");

const hour = 3_600_000;
const windows = z.array(z.object({ start: z.iso.datetime(), end: z.iso.datetime() })).max(8);
export type WindowInput = { start: string; end: string };
export type DeliveryWindow = { key: string; start: Date; end: Date };

// The first window is the confirmed booking. Only the remaining windows
// can be selected. A fresh publication invalidates every prior slot ID.
export function publishWindows(input: WindowInput[], now: Date): DeliveryWindow[] {
  const parsed = windows.safeParse(input);
  if (!parsed.success) throw new CustomError("Provide up to eight UTC windows", 400);
  const result: DeliveryWindow[] = [];
  for (const value of parsed.data) {
    const start = new Date(value.start);
    const end = new Date(value.end);
    const length = end.getTime() - start.getTime();
    if (start <= now || end.getTime() > now.getTime() + 90 * 24 * hour || length < hour / 4 || length > 24 * hour) {
      throw new CustomError("Delivery windows must last 15 minutes to 24 hours within the next 90 days", 400);
    }
    if (result.some(other => other.start < end && other.end > start)) {
      throw new CustomError("Delivery windows cannot overlap", 400);
    }
    result.push({ key: randomUUID(), start, end });
  }
  return result;
}

export function availableWindows(schedule: DeliveryWindow[], now: Date) {
  const [booked, ...others] = schedule;
  return booked && booked.start > now
    ? others.filter(slot => slot.start > now).sort((a, b) => a.start.getTime() - b.start.getTime())
    : [];
}

export function selectWindow(schedule: DeliveryWindow[], slotId: string, now: Date) {
  const selected = availableWindows(schedule, now).find(slot => slot.key === slotId);
  if (!selected) throw new CustomError("Delivery window is no longer available", 409);
  return [selected, ...schedule.filter(slot => slot.key !== slotId && slot.start > now)];
}
