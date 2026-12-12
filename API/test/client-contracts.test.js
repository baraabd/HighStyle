"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { parse, validate } = require("graphql");
const { buildSchema } = require("../app");
const ROOT = path.resolve(__dirname, "../..");
const IGNORE = new Set(["node_modules", ".next", ".git", "public", "coverage", "test-results", "test", "tests", "__tests__"]);

function sourceFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap(entry => {
    if (entry.isSymbolicLink() || IGNORE.has(entry.name)) return [];
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(filename);
    return /\.(?:[cm]?js|jsx|ts|tsx)$/.test(entry.name) && !/\.(?:test|spec|d)\.[^.]+$/.test(entry.name) ? [filename] : [];
  });
}

test("all static storefront and admin GraphQL documents match the executable API schema", async t => {
  const schema = await buildSchema();
  const problems = [];
  const totals = {};
  for (const application of ["frontend", "backend/src"]) {
    let documents = 0;
    let operations = 0;
    for (const filename of sourceFiles(path.join(ROOT, application))) {
      const content = fs.readFileSync(filename, "utf8");
      const relative = path.relative(ROOT, filename).split(path.sep).join("/");
      for (const match of content.matchAll(/\bgql\s*`((?:\\[\s\S]|[^`\\])*)`/g)) {
        documents++;
        const line = content.slice(0, match.index).split("\n").length;
        const location = `${relative}:${line}`;
        if (match[1].includes("${")) {
          problems.push(`${location}: interpolated GraphQL must be explicitly composed and validated; it cannot be silently skipped`);
          continue;
        }
        try {
          const document = parse(match[1]);
          operations += document.definitions.filter(definition => definition.kind === "OperationDefinition").length;
          for (const error of validate(schema, document)) problems.push(`${location}: ${error.message}`);
        } catch (error) {
          problems.push(`${location}: ${error.message}`);
        }
      }
    }
    totals[application] = { documents, operations };
    assert.ok(documents > 0 && operations > 0, `No GraphQL contracts discovered in ${application}`);
  }
  t.diagnostic(`GraphQL contract inventory: ${JSON.stringify(totals)}`);
  assert.equal(problems.length, 0, `Client/API contract violations (${problems.length}):\n${problems.join("\n")}`);
});
