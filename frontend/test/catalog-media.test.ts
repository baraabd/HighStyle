import test from "node:test";
import assert from "node:assert/strict";
import { distance, supportedPhoto } from "../components/common/Collections/visualMatch.ts";
import { commonArrival, sellerDeadline, discoveryQuery, estimatedDays, parseDiscovery } from "../../API/shared/catalogDiscovery.ts";

test("image similarity favors matches in the central subject and rejects malformed grids", () => {
  const grid = new Uint8ClampedArray(256);
  const corner = grid.slice();
  corner[0] = 120;
  const centre = grid.slice();
  centre[(3 * 8 + 3) * 4] = 120;
  assert.equal(distance(grid, grid), 0);
  assert.equal(distance(grid, centre), distance(centre, grid));
  assert.ok(distance(grid, corner) < distance(grid, centre));
  assert.throws(() => distance(grid, grid.slice(1)), RangeError);
});

test("photo selection excludes empty, oversized and active image formats", () => {
  for (const type of ["image/png", "image/jpeg", "image/webp"]) {
    assert.equal(supportedPhoto({ type, size: 1024 }), true);
    for (const size of [0, 6 * 1024 * 1024 + 1]) assert.equal(supportedPhoto({ type, size }), false);
  }
  assert.equal(supportedPhoto({ type: "image/svg+xml", size: 100 }), false);
});

test("Arabic terms and exact fit or compatibility survive catalog search encoding", () => {
  const criteria = { phrase: "قميص", budget: "19.95", fit: "M", fastest: "SA" };
  assert.deepEqual(parseDiscovery(discoveryQuery(criteria, true), true), criteria);
  const digital = { ...criteria, phrase: "Template", fit: "Windows 11", fastest: "" };
  assert.deepEqual(parseDiscovery(discoveryQuery(digital, false), false), digital);
  assert.equal(parseDiscovery("boot max:1500000 fast:***", true).phrase, "boot max:1500000 fast:***");
});

test("merchant transit estimates match the selected region and stay unknown if absent", () => {
  const tags = [null, "eta:AE:2", "eta:SA:0", "eta:SA:91", "ETA:sa:12", "eta:SA:10"];
  assert.equal(estimatedDays(tags, "SA"), 12);
  assert.equal(estimatedDays(tags, "AE"), 2);
  assert.equal(estimatedDays(tags, "BH"), null);
  assert.equal(estimatedDays(tags, ""), null);
  assert.throws(() => estimatedDays(tags, ".*"), RangeError);
});

test("the cart retains the slowest estimate only for destinations shared by every physical item", () => {
  const offers = commonArrival([["eta:SA:3", "eta:AE:4", "eta:SA:5"], ["eta:sa:6", "eta:AE:91"]]);
  assert.deepEqual(offers, [{ region: "SA", days: 6 }]);
  assert.equal(sellerDeadline(offers, "Saudi Arabia"), 6);
  assert.equal(sellerDeadline(offers, " sa "), 6);
  assert.equal(sellerDeadline(offers, "AE"), null);
  assert.deepEqual(commonArrival([[], ["eta:SA:1"]]), []);
  assert.deepEqual(commonArrival([]), []);
});
