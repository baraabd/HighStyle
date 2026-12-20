import test from "node:test";
import assert from "node:assert/strict";
import { assignment, defaults, parseDisplay, sample } from "../components/storefront/experiment.ts";

test("rollout stays off on invalid input and never persists a customer identity", () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
  for (const percent of [undefined, "", "0", "0.5", "101", "-1", "5%", " 1", "true"]) {
    assert.equal(assignment(percent, storage, Math.random), "off");
  }
  assert.equal(assignment("100", storage, Math.random), "maison");
  assert.equal(values.size, 0);
  assert.equal(assignment("5", storage, () => .05), "control");
  assert.equal(assignment("6", storage, () => .9), "maison");
  assert.equal(assignment("5", storage, () => .01), "control");
  assert.deepEqual([...values.values()], ["5"]);
  const blocked = { ...storage, getItem: () => { throw new Error("storage blocked"); } };
  assert.equal(assignment("30", blocked, Math.random), "off");
});

test("increasing the exposure never evicts visitors already participating", () => {
  for (let percent = 1; percent <= 100; percent++) {
    let count = 0;
    for (let bucket = 0; bucket < 100; bucket++) {
      const storage = { getItem: () => String(bucket), setItem() { throw new Error("unnecessary write"); } };
      if (assignment(String(percent), storage, Math.random) === "maison") count++;
    }
    assert.equal(count, percent);
  }
});

test("measurements never include free text and only run in a configured experiment", () => {
  assert.equal(sample("off", "checkout_complete"), null);
  assert.equal(sample("control", "navigation_ms", NaN), null);
  assert.equal(sample("maison", "catalog_result", -1), null);
  assert.deepEqual(sample("control", "paint_ms", 145.72), { cohort: "control", event: "paint_ms", value: 146 });
  assert.equal(sample("maison", "checkout_complete")?.value, 1);
});

test("damaged display settings return to the device preference", () => {
  assert.deepEqual(parseDisplay(null, null), defaults);
  assert.deepEqual(parseDisplay("wrong", "wide"), defaults);
  assert.deepEqual(parseDisplay("dark", "compact"), { theme: "dark", density: "compact" });
});
