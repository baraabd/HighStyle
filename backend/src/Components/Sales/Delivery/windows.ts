export type WindowRange = { start: string; end: string };
export type WindowDraft = WindowRange & { source?: WindowRange };
export const windowLimit = 8;
const minute = 60_000;
const day = 1440 * minute;

// datetime-local uses the administrator's time zone, including the offset on the selected day.
function localMinute(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * minute).toISOString().slice(0, 16);
}

export function asDraft(source: WindowRange): WindowDraft {
  return { start: localMinute(new Date(source.start)), end: localMinute(new Date(source.end)), source };
}

function instant(value: string, original?: string) {
  // Retain the exact instant for unchanged windows, even across a repeated hour in autumn.
  if (original && localMinute(new Date(original)) === value) return Date.parse(original);
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && localMinute(parsed) === value ? parsed.getTime() : NaN;
}

type Check = { issue: "range" | "duration" | "overlap" | "count" } | { windows: WindowRange[] };
export function validateWindows(drafts: WindowDraft[], now = Date.now()): Check {
  if (drafts.length > windowLimit) return { issue: "count" };
  const periods: { start: number; end: number }[] = [];
  for (const draft of drafts) {
    const start = instant(draft.start, draft.source?.start);
    const end = instant(draft.end, draft.source?.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start <= now || end > now + 90 * day) return { issue: "range" };
    if (end - start < 15 * minute || end - start > day) return { issue: "duration" };
    if (periods.some(previous => previous.start < end && start < previous.end)) return { issue: "overlap" };
    periods.push({ start, end });
  }
  // The first window remains the assigned one, even if an alternative is earlier.
  return { windows: periods.map(({ start, end }) => ({ start: new Date(start).toISOString(), end: new Date(end).toISOString() })) };
}
