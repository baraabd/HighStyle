import assert from "node:assert/strict";
import test from "node:test";
import { CRITICAL_ROUTES, GZIP_LIMITS, measureBundles } from "../scripts/performance-budget.mjs";

const manifest = {
  pages: {
    "/_app": ["static/chunks/shared.js", "static/css/main.css"],
    "/[lng]": ["static/chunks/shared.js", "static/chunks/collection.js", "static/css/main.css"],
    "/[lng]/product-details/[id]": ["static/chunks/shared.js", "static/chunks/product.js"],
    "/[lng]/page/account/cart": ["static/chunks/shared.js", "static/chunks/cart.js"]
  }
};
const sizes = { "static/chunks/shared.js": 140000, "static/css/main.css": 80000, "static/chunks/collection.js": 15000, "static/chunks/product.js": 19000, "static/chunks/cart.js": 12000 };

test("gzip budget counts shared files once and covers all critical routes", () => {
  const result = measureBundles(manifest, file => sizes[file]);
  assert.equal(result.routes.length, 3);
  assert.deepEqual(result.routes.map(x => x.route), CRITICAL_ROUTES);
  assert.equal(result.sharedJS, 140000);
  assert.equal(result.routes[0].total, 235000);
});

test("budget fails closed on missing route, large bundles and malformed assets", () => {
  assert.throws(() => measureBundles({ pages: { "/_app": ["static/a.js"] } }, () => 1), /Missing critical/);
  assert.throws(() => measureBundles(manifest, () => 600000), /exceeds gzip budget/);
  assert.throws(() => measureBundles(manifest, () => NaN), /Invalid bundle weight/);
  assert.ok(GZIP_LIMITS.routeTotal <= 400000);
});
