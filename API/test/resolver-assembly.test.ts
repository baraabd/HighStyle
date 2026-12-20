import test from "node:test";
import assert from "node:assert/strict";
import { mergeResolvers } from "../GraphQL/support/mergeResolvers";
import { secureResolvers } from "../Security/resolverPolicy";
import { readFileSync } from "node:fs";
import path from "node:path";

const resolve = () => "result";
const part = (name: string, resolvers: unknown) => ({ name, resolvers });

test("named modules compose queries, mutations and field resolvers without mutation", () => {
  const query = Object.freeze({ one: resolve });
  const original = Object.freeze({ Query: query });
  const result = mergeResolvers([part("one", original), part("two", { Query: { two: resolve }, Mutation: { add: resolve }, Product: { title: resolve } })]);
  assert.deepEqual(Object.keys(result.Query), ["one", "two"]);
  assert.equal(result.Query.one(), "result");
  assert.equal(result.Mutation.add, resolve);
  assert.equal(result.Product.title, resolve);
  assert.notEqual(result.Query, query);
  assert.deepEqual(Object.keys(original.Query), ["one"]);
});

for (const type of ["Query", "Mutation", "PhysicalProduct"]) {
  test(`duplicate ${type} field fails even if the functions are identical`, () => {
    assert.throws(() => mergeResolvers([
      part("first", { [type]: { same: resolve } }), part("second", { [type]: { same: resolve } }),
    ]), new RegExp(`Duplicate resolver ${type}\\.same in first and second`));
  });
}

test("same field name in different GraphQL types is valid", () => {
  const result = mergeResolvers([part("read", { Query: { item: resolve } }), part("write", { Mutation: { item: resolve } })]);
  assert.equal(result.Query.item, resolve);
  assert.equal(result.Mutation.item, resolve);
});

test("module names must be distinct and nonempty", () => {
  assert.throws(() => mergeResolvers([part("", {})]), /nonempty/);
  assert.throws(() => mergeResolvers([part(" ", {})]), /nonempty/);
  assert.throws(() => mergeResolvers([part("x", {}), part("x", {})]), /Duplicate resolver module/);
});

test("invalid root/module/map shapes fail closed", () => {
  for (const value of [null, undefined, 0, "x", {}, []]) assert.throws(() => mergeResolvers(value), TypeError);
  for (const value of [null, [], 0, "x", new Date()]) assert.throws(() => mergeResolvers([value]), TypeError);
  for (const value of [null, [], 0, "x", new Date()]) assert.throws(() => mergeResolvers([part("x", value)]), TypeError);
  for (const value of [null, [], 0, "x", new Date(), resolve]) assert.throws(() => mergeResolvers([part("x", { Query: value })]), TypeError);
});

for (const name of ["__proto__", "constructor", "prototype", "__schema", "bad-name", "1name", ""]) {
  test(`reserved or malformed names are rejected: ${JSON.stringify(name)}`, () => {
    assert.throws(() => mergeResolvers([part("x", { [name]: { field: resolve } })]), TypeError);
    assert.throws(() => mergeResolvers([part("x", { Query: { [name]: resolve } })]), TypeError);
    assert.equal(Reflect.get(Object.prototype, "field"), undefined);
  });
}

test("non-function resolvers are not silently installed", () => {
  for (const value of [null, 1, "x", {}, { resolve }, undefined]) {
    assert.throws(() => mergeResolvers([part("x", { Query: { field: value } })]), /must be a function/);
  }
});

test("getters are rejected without executing them", () => {
  let calls = 0;
  const fieldMap = Object.defineProperty({}, "one", { enumerable: true, get() { calls++; return resolve; } });
  assert.throws(() => mergeResolvers([part("x", { Query: fieldMap })]), /data property/);
  const typeMap = Object.defineProperty({}, "Query", { enumerable: true, get() { calls++; return {}; } });
  assert.throws(() => mergeResolvers([part("x", typeMap)]), /data property/);
  const entry = Object.defineProperty({ resolvers: {} }, "name", { enumerable: true, get() { calls++; return "x"; } });
  assert.throws(() => mergeResolvers([entry]), /data property/);
  assert.equal(calls, 0);
});

test("symbol and non-enumerable definitions are rejected, not dropped", () => {
  assert.throws(() => mergeResolvers([part("x", { Query: { [Symbol("field")]: resolve } })]), /symbol/);
  const fields = Object.defineProperty({}, "hidden", { value: resolve });
  assert.throws(() => mergeResolvers([part("x", { Query: fields })]), /data property/);
});

test("null-prototype maps are accepted without losing fields", () => {
  const fields = Object.assign(Object.create(null), { one: resolve });
  assert.equal(mergeResolvers([part("x", { Query: fields })]).Query.one, resolve);
});

test("new unlisted operations still fail authorization after assembly", async () => {
  let reached = false;
  const composed = mergeResolvers([part("new", { Query: { notAuthorized: () => { reached = true; } } })]);
  const secured = secureResolvers(composed);
  await assert.rejects(async () => secured.Query.notAuthorized(null, {}, {}), { statusCode: 403 });
  assert.equal(reached, false);
});

test("actual schema boundary keeps the authorization wrapper outside the merger", () => {
  const source = readFileSync(path.join(__dirname, "../../GraphQL/Resolver/index.ts"), "utf8");
  assert.match(source, /const resolver = mergeResolvers\(/);
  assert.match(source, /export = secureResolvers\(resolver\)/);
  assert.equal((source.match(/resolvers: /g) || []).length, 22);
});


test("Object prototype method names cannot mutate shared prototypes", () => {
  const original = Object.prototype.toString;
  const result = mergeResolvers([part("x", { toString: { field: resolve }, Query: { toString: resolve } })]);
  assert.equal(Object.getPrototypeOf(result), null);
  assert.notEqual(result.toString, original);
  assert.equal(Object.entries(result).find(([name]) => name === "toString")?.[1].field, resolve);
  assert.equal(result.Query.toString, resolve);
  assert.equal(Object.hasOwn(original, "field"), false);
});
