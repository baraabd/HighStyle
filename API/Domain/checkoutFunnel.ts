const hour = 60 * 60 * 1000;
const day = 24 * hour;

// Allow the 45-minute payment hold and an additional reconciliation interval.
// Half-open windows put a checkout on exactly one side of the comparison.
export function funnelWindows(now: Date) {
  const end = now.getTime() - hour;
  return { start: new Date(end - 2 * day), split: new Date(end - day), end: new Date(end) };
}

export const minimumAttempts = 20;
export const minimumCustomers = 5;

export type FunnelSample = {
  step: "SETUP" | "PAYMENT";
  dimension: "ALL" | "GATEWAY" | "POSTAL";
  segment: string;
  attempts: number;
  exits: number;
  previousAttempts: number;
  previousExits: number;
};

function excess(row: FunnelSample) {
  return row.exits * row.previousAttempts - row.previousExits * row.attempts;
}

function difference(row: FunnelSample) {
  return excess(row) / (row.attempts * row.previousAttempts);
}

export function rankBottlenecks(rows: readonly FunnelSample[]) {
  // Compare integer cross-products to include exactly 15 percentage points.
  return rows.filter(row => row.attempts >= minimumAttempts && row.previousAttempts >= minimumAttempts &&
    100 * excess(row) >= 15 * row.attempts * row.previousAttempts)
    .sort((a, b) => difference(b) - difference(a) || b.attempts - a.attempts ||
      a.step.localeCompare(b.step) || a.dimension.localeCompare(b.dimension) || a.segment.localeCompare(b.segment))
    .slice(0, 12);
}
