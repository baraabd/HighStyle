import { test } from "node:test";
import assert from "node:assert/strict";
import { asDraft, validateWindows } from "../src/Components/Sales/Delivery/windows.ts";

const now = Date.parse("2027-01-01T00:00:00Z");
function range(start: number, minutes = 60) {
  return {
    start: new Date(now + start * 60_000).toISOString(),
    end: new Date(now + (start + minutes) * 60_000).toISOString(),
  };
}

test("a later confirmed window stays first with earlier alternatives and exact instants preserved", () => {
  const windows = [range(300.5), range(60, 15), range(75)];
  assert.deepEqual(validateWindows(windows.map(asDraft), now), { windows });
  assert.deepEqual(validateWindows([], now), { windows: [] });
});

test("edits use local wall time, preserving unedited server instants", () => {
  const draft = asDraft(range(120.5));
  const later = asDraft(range(180));
  assert.deepEqual(validateWindows([{ ...draft, end: later.end }], now), {
    windows: [{ start: range(120.5).start, end: range(180).end }],
  });
});

test("invalid calendar data, past slots, overlap, excess windows and unsupported durations are blocked", () => {
  const slots = (start: number, length: number) => validateWindows([asDraft(range(start, length))], now);
  assert.deepEqual(validateWindows([{ start: "invalid", end: "" }], now), { issue: "range" });
  assert.deepEqual(slots(0, 60), { issue: "range" });
  assert.deepEqual(slots(90 * 1440 - 20, 30), { issue: "range" });
  for (const duration of [14, 0, -30, 1441]) assert.deepEqual(slots(60, duration), { issue: "duration" });
  assert.deepEqual(validateWindows([range(90), range(60)].map(asDraft), now), { issue: "overlap" });
  assert.deepEqual(validateWindows([range(60), range(60)].map(asDraft), now), { issue: "overlap" });
  assert.deepEqual(validateWindows(Array.from({ length: 9 }, (_, i) => asDraft(range(60 * (i + 1)))), now), { issue: "count" });
});
