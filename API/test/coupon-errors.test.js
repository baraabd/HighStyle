"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const vm = require("node:vm");
const CustomError = require("../Utilities/CustomError");

// Execute the actual resolver and permission decorator, substituting only model I/O.
function load(relative, models) {
  const filename = path.resolve(__dirname, relative);
  const actualRequire = createRequire(filename);
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(filename, "utf8"), {
    module,
    require: name => Object.hasOwn(models, name) ? models[name] : actualRequire(name),
  }, { filename });
  return module.exports;
}

function fixture(coupon) {
  const permissions = load("../Utilities/permissionMiddleware.js", {
    "../Model/permissionModel": { findOne: async () => { throw new Error("Unexpected permission lookup"); } },
  });
  return load("../GraphQL/Resolver/couponResolver.js", {
    "../../Model/couponModel": coupon,
    "../../Utilities/permissionMiddleware": permissions,
  });
}

test("coupon list database errors become controlled errors, not ReferenceError", async () => {
  const resolvers = fixture({ find: () => { throw new Error("Database unavailable"); } });
  await assert.rejects(resolvers.Query.getAllCoupons(null, {}), error =>
    error instanceof CustomError && error.statusCode === 500);
});

test("coupon lookup database errors preserve the existing 404 contract", async () => {
  const resolvers = fixture({ findById: async () => { throw new Error("Invalid identifier"); } });
  await assert.rejects(resolvers.Query.getCouponByID(null, { id: "invalid" }), error =>
    error instanceof CustomError && error.statusCode === 404 && error.message === "Coupon not found");
});

test("successful coupon reads preserve returned data", async () => {
  const coupon = { _id: "111111111111111111111111", code: "TEST_ONLY" };
  const resolvers = fixture({ findById: async () => coupon });
  assert.equal(await resolvers.Query.getCouponByID(null, { id: coupon._id }), coupon);
});

test("coupon mutation retains the actual unauthenticated permission rejection", async () => {
  const resolvers = fixture({});
  await assert.rejects(resolvers.Mutation.createCoupon(null, { input: {} }, null), error =>
    error instanceof CustomError && error.statusCode === 401);
});
