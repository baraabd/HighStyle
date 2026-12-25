import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { API } from "typescript/sync";
import { isFunctionLike, SyntaxKind, type Node } from "typescript/ast";

// Generated Next and API bundles are ignored by Git. Include new, untracked source in local checks.
const paths = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
  { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }).split("\0").filter(file => file && existsSync(file));
const issues: string[] = [];
const included = new Set<string>();
let checked = 0;
const api = new API();
try {
  for (const project of ["tsconfig.json", "API/tsconfig.json", "frontend/tsconfig.json", "backend/tsconfig.json", "europe/tsconfig.json"]) {
    const { options, fileNames, errors } = api.parseConfigFile(project);
    if (errors.length || !options.strict || options.allowJs || options.noImplicitAny === false ||
        options.strictNullChecks === false || options.noCheck || !options.noUnusedLocals || !options.noUnusedParameters) {
      issues.push(project + " must keep strict TypeScript and unused-symbol checks enabled");
    }
    for (const file of fileNames) included.add(resolve(file));
  }
  // Compare complete bodies only. Short callbacks (getters and simple predicates) are usually incidental.
  const bodies = new Map<string, string>();
  for (const path of paths) {
    if (/\.[cm]?jsx?$/i.test(path)) issues.push(path);
    if (!/\.[cm]?tsx?$/i.test(path)) continue;
    if (!included.has(resolve(path))) issues.push(path + " is not covered by a strict tsconfig");
    checked++;
    const lease = api.createSourceFileFromFile(path);
    const source = lease.sourceFile;
    if (/@ts-(?:ignore|nocheck)\b/.test(source.text)) issues.push(path + " disables type checking");
    function inspect(node: Node) {
      if (isFunctionLike(node) && "body" in node && node.body) {
        const body = node.body.getText(source).replace(/\s+/g, " ").trim();
        if (body.length >= 60) {
          const location = path + ":" + (source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1);
          const first = bodies.get(body);
          if (first) issues.push("Duplicate function bodies in " + first + " and " + location);
          else bodies.set(body, location);
        }
      }
      if (node.kind === SyntaxKind.AnyKeyword) {
        const row = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
        issues.push(path + ":" + row + " unsafe type");
      }
      node.forEachChild(inspect);
    }
    try { inspect(source); } finally { lease.dispose(); }
  }
} finally {
  api.close();
}
if (!checked || issues.length) throw new Error("Source policy failed\n" + issues.join("\n"));
process.stdout.write(`Source policy passed for ${checked} TypeScript files.\n`);
