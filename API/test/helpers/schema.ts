import assert from "node:assert/strict";

// Keep the original fixtures immutable. These are the reviewed additions, in SDL order.
export const resolverExtensions = ["gulf", "tracking", "exchange", "wallet", "replenishment"] as const;
export const schemaExtensions = [...resolverExtensions, "savedCart", "discovery"] as const;

export const ownership: {
  activeModels: { model: string; path: string }[];
  domainOwners: Record<string, string[]>;
  prohibitedShadowModels: string[];
} = require("../../../../docs/commerce/entity-ownership.json");

// Archived Git blobs are inert data. Only the GraphQL text is ever interpreted.
export const baseline: {
  compositionOrder: string[];
  definitions: Record<string, string>;
  blobs: Record<string, string>;
} = require("../../../test/fixtures/s01-legacy-type-definitions.json");
export const legacySources = Object.fromEntries(Object.keys(baseline.definitions).map(file => {
  const match = baseline.blobs[file].match(/gql\x60([\s\S]*?)\x60/);
  assert.ok(match, file);
  return [file, match[1]];
}));
