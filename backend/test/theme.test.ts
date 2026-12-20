import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { compileAsync } from "sass-embedded";

test("the complete admin theme compiles without Sass deprecations", async () => {
  const deprecations: string[] = [];
  const { css } = await compileAsync(fileURLToPath(new URL("../src/index.scss", import.meta.url)), {
    verbose: true,
    logger: {
      warn(message, options) {
        if (options.deprecation) deprecations.push(message);
        else console.warn(message);
      },
    },
  });
  assert.deepEqual(deprecations, []);
  assert.match(css, /\.fa-spin\b/);
  assert.match(css, /\.rtl\b/);
});
