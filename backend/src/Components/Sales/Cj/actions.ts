import type { CjOrder, Overview } from "./operations";

import { CJ_STAGES as stages, CJ_COUNTRIES as countries, CJ_MARKUP_LIMIT, cjRetailCents } from "../../../../../API/shared/cjCatalog.ts";
export { stages, countries, cjRetailCents, CJ_MARKUP_LIMIT };

export function nextStep({ cjOrderId, status, pendingAction }: Pick<CjOrder, "cjOrderId" | "status" | "pendingAction">) {
  const index = stages.findIndex(stage => status === stage);
  const target = stages[index + 1];
  if (!cjOrderId || pendingAction || index < 0 || !target) return null;
  return { action: index === 0 ? "PAY" as const : "ADVANCE" as const, target, canTrack: index > 0 };
}

export function toBasisPoints(percent: string) {
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(percent)) return null;
  const bps = Math.round(Number(percent) * 100);
  return bps <= CJ_MARKUP_LIMIT ? bps : null;
}

export function validTracking(input: string) {
  const value = input.trim().toUpperCase();
  return /^[A-Z0-9-]{5,48}$/.test(value) ? value : null;
}

export function syncing(status: string) {
  return ["RUNNING", "QUEUED", "DELAYED"].includes(status);
}

export function refreshInterval({ queued, active, orders, runs }: Overview) {
  if (orders.some(order => order.pendingAction) || runs.some(run => syncing(run.status))) return 5_000;
  return queued + active > 0 ? 15_000 : 60_000;
}

export const hasValidReason = (reason: string) => reason.trim().length >= 3 && reason.length <= 240 && !/[\x00-\x1f]/.test(reason);
