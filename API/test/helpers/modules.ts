import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";

// Load compiled CommonJS in isolation. Leave undeclared imports untouched.
export function loadFixture<T>(filename: string, substitutes: Record<string, unknown>, globals: Record<string, unknown> = {}) {
  const localRequire = createRequire(filename);
  const module: { exports: unknown } = { exports: {} };
  runInNewContext(readFileSync(filename, "utf8"), {
    module, exports: module.exports, __filename: filename,
    require: (name: string) => Object.hasOwn(substitutes, name) ? substitutes[name] : localRequire(name),
    ...globals,
  }, { filename });
  return module.exports as T;
}
