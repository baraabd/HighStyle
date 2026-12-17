import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import ts from "typescript";

// Generated Next and API bundles are ignored by Git. Include new, untracked source in local checks.
const paths = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
  { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }).split("\0").filter(file => file && existsSync(file));
const issues: string[] = [];
// Compare complete bodies only. Short callbacks (getters and simple predicates) are usually incidental.
const bodies = new Map<string, string>();
let checked = 0;
for (const path of paths) {
  if (/\.[cm]?jsx?$/i.test(path)) issues.push(path);
  if (!/\.[cm]?tsx?$/i.test(path)) continue;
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
