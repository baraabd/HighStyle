"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { createHash } = require("node:crypto");
const path = require("node:path");
const contract = require("../Domain/commerceContracts");
const { PUBLIC_COMMERCE_ENUMS, commerceEnumsSDL } = require("../GraphQL/support/commerceEnums");
const baseline = require("./fixtures/s01-legacy-type-definitions.json");
const legacySources = Object.fromEntries(Object.keys(baseline.definitions).map(file => {
  const source = fs.readFileSync(path.join(__dirname, "fixtures/s01-legacy", file), "utf8");
  const match = source.match(/gql`([\s\S]*?)`/);
  assert.ok(match, file);
  return [file, match[1]];
}));
const root = path.join(__dirname, "../GraphQL/TypeDef");
const normalize = source => source.replace(/\s+/g, " ").trim();
const centralNames = Object.keys(PUBLIC_COMMERCE_ENUMS);

function withoutCentralDefinitions(source) {
  let result = source;
  for (const name of centralNames) {
    result = result.replace(new RegExp(`enum ${name} \\{[^}]*\\}`, "g"), "");
  }
  for (const name of ["ShippingAddressInput", "OrderProductInput"]) {
    result = result.replace(new RegExp(`input ${name} \\{[^}]*\\}`, "g"), "");
  }
  return result.replace(/scalar Upload\b/g, "");
}

test("public enum generation reads the canonical domain tuples, without copies", () => {
  assert.equal(PUBLIC_COMMERCE_ENUMS.ProductType, contract.PRODUCT_TYPES);
  assert.equal(PUBLIC_COMMERCE_ENUMS.ProductStatus, contract.PRODUCT_STATUSES);
  assert.equal(PUBLIC_COMMERCE_ENUMS.LicenseType, contract.LICENSE_TYPES);
  assert.equal(PUBLIC_COMMERCE_ENUMS.OrderStatus, contract.ORDER_STATUSES);
  assert.equal(PUBLIC_COMMERCE_ENUMS.PaymentStatus, contract.PAYMENT_STATUSES);
  assert.equal(PUBLIC_COMMERCE_ENUMS.TransactionStatus, contract.TRANSACTION_STATUSES);
  assert.ok(Object.isFrozen(PUBLIC_COMMERCE_ENUMS));
  assert.ok(Object.isFrozen(contract));
  assert.throws(() => { contract.PRODUCT_TYPES = []; }, TypeError);
});

test("emitted public enum names and ordered values remain backward compatible", () => {
  const generated = commerceEnumsSDL();
  const legacy = Object.values(legacySources).join("\n");
  for (const [name, values] of Object.entries(PUBLIC_COMMERCE_ENUMS)) {
    const pattern = new RegExp(`enum ${name} \\{([^}]*)\\}`, "g");
    const emitted = [...generated.matchAll(pattern)];
    assert.equal(emitted.length, 1, name);
    assert.deepEqual(emitted[0][1].trim().split(/\s+/), [...values]);
    const old = [...legacy.matchAll(pattern)];
    assert.ok(old.length > 0, name);
    for (const previous of old) assert.deepEqual(previous[1].trim().split(/\s+/), [...values]);
  }
  assert.equal([...generated.matchAll(/\benum /g)].length, 6);
  assert.doesNotMatch(generated, /InventoryStatus/, "do not change the legacy String field to an enum");
});

for (const [file, previous] of Object.entries(legacySources)) {
  test(`source-level compatibility: unrelated definitions in ${file} remain unchanged`, () => {
    const current = fs.readFileSync(path.join(root, file), "utf8").match(/gql`([\s\S]*?)`/);
    assert.ok(current, file);
    assert.equal(normalize(withoutCentralDefinitions(current[1])), normalize(withoutCentralDefinitions(previous)));
    for (const name of centralNames) assert.doesNotMatch(current[1], new RegExp(`enum ${name}\\b`));
    for (const name of ["ShippingAddressInput", "OrderProductInput"]) {
      assert.doesNotMatch(current[1], new RegExp(`input ${name}\\b`));
    }
    assert.doesNotMatch(current[1], /scalar Upload\b/);
  });
}

test("shared input definitions retain every legacy shape and have one owner", () => {
  const shared = fs.readFileSync(path.join(root, "commerceTypeDef.js"), "utf8");
  for (const name of ["ShippingAddressInput", "OrderProductInput"]) {
    const pattern = new RegExp(`input ${name} \\{[^}]*\\}`, "g");
    const current = [...shared.matchAll(pattern)];
    assert.equal(current.length, 1);
    for (const source of Object.values(legacySources)) {
      for (const old of source.matchAll(pattern)) assert.equal(normalize(old[0]), normalize(current[0][0]));
    }
  }
  assert.equal([...shared.matchAll(/scalar Upload\b/g)].length, 1);
  const index = fs.readFileSync(path.join(root, "index.js"), "utf8");
  assert.match(index, /require\("\.\/commerceTypeDef"\)/);
  assert.equal([...index.matchAll(/\$\{commerceTypeDef\}/g)].length, 1);
});

test("legacy fixtures retain their verified Git blobs and original composition order", () => {
  assert.deepEqual([...baseline.compositionOrder].sort(), Object.keys(baseline.definitions).sort());
  assert.equal(new Set(baseline.compositionOrder).size, 19);
  for (const [file, expected] of Object.entries(baseline.definitions)) {
    const bytes = fs.readFileSync(path.join(__dirname, "fixtures/s01-legacy", file));
    const actual = createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
    assert.equal(actual, expected, file);
  }
  const index = fs.readFileSync(path.join(root, "index.js"), "utf8");
  const imports = Object.fromEntries([...index.matchAll(/const (\w+) = require\("\.\/([^\"]+)"\);/g)]
    .map(match => [match[1], `${match[2]}.js`]));
  const currentOrder = [...index.matchAll(/\$\{(\w+)\}/g)].map(match => imports[match[1]]);
  assert.deepEqual(currentOrder, ["commerceTypeDef.js", ...baseline.compositionOrder, "gulfTypeDef.js"]);
});
