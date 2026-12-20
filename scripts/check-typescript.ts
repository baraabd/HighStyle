import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import ts from "typescript";

// Generated Next and API bundles are ignored by Git. Include new, untracked source in local checks.
const paths = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
  { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }).split("\0").filter(file => file && existsSync(file));
const issues: string[] = [];
const included = new Set<string>();
for (const project of ["tsconfig.json", "API/tsconfig.json", "frontend/tsconfig.json", "backend/tsconfig.json"]) {
  const config = ts.readConfigFile(project, ts.sys.readFile);
  if (config.error) throw new Error("Cannot read " + project);
  const { options, fileNames, errors } = ts.parseJsonConfigFileContent(config.config, ts.sys, resolve(dirname(project)));
  if (errors.length || !options.strict || options.allowJs || options.noImplicitAny === false ||
      options.strictNullChecks === false || options.noCheck || !options.noUnusedLocals || !options.noUnusedParameters) {
    issues.push(project + " must keep strict TypeScript and unused-symbol checks enabled");
  }
  for (const file of fileNames) included.add(resolve(file));
}
// Compare complete bodies only. Short callbacks (getters and simple predicates) are usually incidental.
const bodies = new Map<string, string>();
let checked = 0;
for (const path of paths) {
  if (/\.[cm]?jsx?$/i.test(path)) issues.push(path);
  if (!/\.[cm]?tsx?$/i.test(path)) continue;
  if (!included.has(resolve(path))) issues.push(path + " is not covered by a strict tsconfig");
  checked++;
  const source = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest);
  if (/@ts-(?:ignore|nocheck)\b/.test(source.text)) issues.push(path + " disables type checking");
  function inspect(node: ts.Node) {
    if (ts.isFunctionLike(node) && "body" in node && node.body) {
      const body = node.body.getText(source).replace(/\s+/g, " ").trim();
      if (body.length >= 60) {
        const location = path + ":" + (source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1);
        const first = bodies.get(body);
        if (first) issues.push("Duplicate function bodies in " + first + " and " + location);
        else bodies.set(body, location);
      }
    }
    if (node.kind === ts.SyntaxKind.AnyKeyword) {
      const row = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
      issues.push(path + ":" + row + " unsafe type");
    }
    ts.forEachChild(node, inspect);
  }
  inspect(source);
}
if (!checked || issues.length) throw new Error("Source policy failed\n" + issues.join("\n"));
process.stdout.write(`Source policy passed for ${checked} TypeScript files.\n`);
