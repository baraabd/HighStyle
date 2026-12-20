export type Resolver = (...args: unknown[]) => unknown;
export type ResolverMap = Record<string, Record<string, Resolver>>;

const GRAPHQL_NAME = /^[_A-Za-z][_0-9A-Za-z]*$/;
const RESERVED_KEYS = new Set(["__proto__", "prototype", "constructor"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function assertName(value: string, label: string): void {
  if (!GRAPHQL_NAME.test(value) || RESERVED_KEYS.has(value) || value.startsWith("__")) {
    throw new TypeError(`Invalid ${label}: ${value}`);
  }
}

/**
 * Reject accessors so inspection cannot execute module-defined getters. Reject
 * symbols and hidden keys instead of silently omitting executable definitions.
 */
function dataEntries(record: Record<string, unknown>, label: string): [string, unknown][] {
  return Reflect.ownKeys(record).map(key => {
    if (typeof key !== "string") throw new TypeError(`${label} contains a symbol key`);
    const descriptor = Object.getOwnPropertyDescriptor(record, key);
    if (!descriptor || !("value" in descriptor) || !descriptor.enumerable) {
      throw new TypeError(`${label}.${key} must be an enumerable data property`);
    }
    return [key, descriptor.value];
  });
}

/**
 * Build a fresh resolver map and fail on every duplicate, including aliases to
 * the same function. The caller must pass the result through secureResolvers.
 */
function mergeResolvers(modules: unknown): ResolverMap {
  if (!Array.isArray(modules) || modules.length === 0) {
    throw new TypeError("At least one named resolver module is required");
  }
  const merged: ResolverMap = Object.create(null);
  const owners = new Map<string, string>();
  const names = new Set<string>();
  for (const entry of modules) {
    if (!isRecord(entry)) throw new TypeError("Every resolver module must be a plain record");
    dataEntries(entry, "resolver module");
    if (!Object.hasOwn(entry, "name") || !Object.hasOwn(entry, "resolvers") ||
        typeof entry.name !== "string" || !entry.name.trim()) {
      throw new TypeError("Every resolver module needs a nonempty name");
    }
    if (names.has(entry.name)) throw new TypeError(`Duplicate resolver module: ${entry.name}`);
    names.add(entry.name);
    if (!isRecord(entry.resolvers)) throw new TypeError(`Invalid resolver map: ${entry.name}`);
    for (const [type, fields] of dataEntries(entry.resolvers, entry.name)) {
      assertName(type, "resolver type");
      if (!isRecord(fields)) throw new TypeError(`${entry.name}.${type} must be a field map`);
      const target = merged[type] ?? {};
      if (!Object.hasOwn(merged, type)) merged[type] = target;
      for (const [field, resolve] of dataEntries(fields, `${entry.name}.${type}`)) {
        assertName(field, "resolver field");
        if (typeof resolve !== "function") throw new TypeError(`${entry.name}.${type}.${field} must be a function`);
        const key = `${type}.${field}`;
        if (owners.has(key)) {
          throw new Error(`Duplicate resolver ${key} in ${owners.get(key)} and ${entry.name}`);
        }
        owners.set(key, entry.name);
        target[field] = resolve as Resolver;
      }
    }
  }
  return merged;
}

export { mergeResolvers };
