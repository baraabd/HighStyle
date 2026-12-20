import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { isTypeDefinitionNode, print } from "graphql";
import definitions = require("../GraphQL/TypeDef");
import { createHash } from "node:crypto";
import path from "node:path";
import contract = require("../Domain/commerceContracts");
import { PUBLIC_COMMERCE_ENUMS, commerceEnumsSDL } from "../GraphQL/support/commerceEnums";
import { baseline, legacySources } from "./helpers/schema";
import { expectedCatalogSource } from "./helpers/catalogContract";

const root = path.join(__dirname, "../../GraphQL/TypeDef");
const normalize = (source: string) => source.replace(/\s+/g, " ").trim();
const centralNames = Object.keys(PUBLIC_COMMERCE_ENUMS);

function withoutCentralDefinitions(source: string) {
  let result = source;
  for (const name of centralNames) {
    result = result.replace(new RegExp(`enum ${name} \\{[^}]*\\}`, "g"), "");
  }
  for (const name of ["ShippingAddressInput", "OrderProductInput"]) {
    result = result.replace(new RegExp(`input ${name} \\{[^}]*\\}`, "g"), "");
  }
  return result
    .replace(/scalar Upload\b/g, "")
    .replace(/type (?:Category|Subcategory) \{[^}]*\}/g, "")
    .replace(/input PaginationInput \{[^}]*\}/g, "");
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
  assert.throws(() => { Object.defineProperty(contract, "PRODUCT_TYPES", { value: [] }); }, TypeError);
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

for (const file of Object.keys(legacySources)) {
  test(`source-level compatibility: unrelated definitions in ${file} remain unchanged`, () => {
    const current = fs.readFileSync(path.join(root, path.parse(file).name + ".ts"), "utf8").match(/gql`([\s\S]*?)`/);
    assert.ok(current, file);
    const expected = expectedCatalogSource(file);
    assert.equal(normalize(withoutCentralDefinitions(current[1])), normalize(withoutCentralDefinitions(expected)));
    for (const name of centralNames) assert.doesNotMatch(current[1], new RegExp(`enum ${name}\\b`));
    for (const name of ["ShippingAddressInput", "OrderProductInput"]) {
      assert.doesNotMatch(current[1], new RegExp(`input ${name}\\b`));
    }
    assert.doesNotMatch(current[1], /scalar Upload\b/);
  });
}

test("every non-root type has one definition and shared catalog contracts preserve the legacy merged shape", () => {
  const owners = new Map<string, string>();
  for (const node of definitions.definitions) {
    if (!isTypeDefinitionNode(node)) continue;
    const name = node.name.value;
    if (name === "Query" || name === "Mutation") continue;
    assert.ok(!owners.has(name), `Duplicate GraphQL definition for ${name}`);
    owners.set(name, normalize(print(node)));
  }
  assert.equal(owners.get("PaginationInput"), "input PaginationInput { page: Int! limit: Int! }");
  assert.equal(owners.get("Category"), "type Category { id: ID! name: String! type: ItemType! image: String description: String! subcategories: [Subcategory] }");
  assert.equal(owners.get("Subcategory"), "type Subcategory { id: ID! name: String! image: String type: ItemType! description: String! category: Category! }");
});

test("shared input definitions retain every legacy shape and have one owner", () => {
  const shared = fs.readFileSync(path.join(root, "commerceTypeDef.ts"), "utf8");
  for (const name of ["ShippingAddressInput", "OrderProductInput"]) {
    const pattern = new RegExp(`input ${name} \\{[^}]*\\}`, "g");
    const current = [...shared.matchAll(pattern)];
    assert.equal(current.length, 1);
    for (const source of Object.values(legacySources)) {
      for (const old of source.matchAll(pattern)) assert.equal(normalize(old[0]), normalize(current[0][0]));
    }
  }
  assert.equal([...shared.matchAll(/scalar Upload\b/g)].length, 1);
  const index = fs.readFileSync(path.join(root, "index.ts"), "utf8");
  assert.match(index, /require\("\.\/commerceTypeDef"\)/);
  assert.equal([...index.matchAll(/\$\{commerceTypeDef\}/g)].length, 1);
});

test("legacy fixtures retain their verified Git blobs and original composition order", () => {
  assert.deepEqual([...baseline.compositionOrder].sort(), Object.keys(baseline.definitions).sort());
  assert.equal(new Set(baseline.compositionOrder).size, 19);
  for (const [file, expected] of Object.entries(baseline.definitions)) {
    const bytes = Buffer.from(baseline.blobs[file]);
    const actual = createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
    assert.equal(actual, expected, file);
  }
  const index = fs.readFileSync(path.join(root, "index.ts"), "utf8");
  const imports = Object.fromEntries([...index.matchAll(/import (\w+) = require\("\.\/([^\"]+)"\);/g)]
    .map(match => [match[1], `${match[2]}.js`]));
  const currentOrder = [...index.matchAll(/\$\{(\w+)\}/g)].map(match => imports[match[1]]);
  assert.deepEqual(currentOrder, ["commerceTypeDef.js", ...baseline.compositionOrder, "gulfTypeDef.js"]);
});
