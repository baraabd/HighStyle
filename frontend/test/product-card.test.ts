import assert from "node:assert/strict";
import test from "node:test";
import { cardPhotos, resolveChoice, visibleRating } from "../components/storefront/productCardState.ts";
import { imageSource } from "../components/storefront/commerce.ts";

test("the card keeps only usable distinct photos, in catalog order", () => {
  const valid = ["/uploads/first.jpg", "https://cdn.example/second.jpg"];
  assert.deepEqual(cardPhotos(["", valid[0], "//invalid", valid[0], valid[1]]), valid);
  for (const empty of [null, [], ["/invalid/path"]]) {
    assert.deepEqual(cardPhotos(empty), [imageSource(null)]);
  }
});

test("quick add requires explicit choices for ambiguous or changed variants", () => {
  assert.equal(resolveChoice([], "M"), "");
  assert.equal(resolveChoice(["M"], ""), "M");
  assert.equal(resolveChoice(["M", "L"], ""), null);
  assert.equal(resolveChoice(["M", "L"], "L"), "L");
  assert.equal(resolveChoice(["M", "S"], "L"), null);
});

test("hidden or malformed review data never renders a misleading score", () => {
  assert.deepEqual(visibleRating(4.75, 12), { average: 4.75, count: 12 });
  for (const rating of [null, undefined, NaN, 0, 5.2]) assert.equal(visibleRating(rating, 1), null);
  for (const count of [undefined, -1, 0, 1.2]) assert.equal(visibleRating(4.8, count), null);
});
