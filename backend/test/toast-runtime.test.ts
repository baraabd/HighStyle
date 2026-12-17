import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const load = createRequire(import.meta.url);
const backend = new URL("../", import.meta.url);

test("locked React-Toastify version is the App Router-compatible v10 release", () => {
  const pkg = JSON.parse(readFileSync(new URL("package.json", backend), "utf8"));
  const lock = JSON.parse(readFileSync(new URL("package-lock.json", backend), "utf8"));
  const toast = lock.packages["node_modules/react-toastify"];

  assert.equal(pkg.dependencies["react-toastify"], "10.0.5");
  assert.equal(lock.packages[""].dependencies["react-toastify"], "10.0.5");
  assert.equal(toast.version, "10.0.5");
  assert.equal(toast.dependencies.clsx, "^2.1.0");
  assert.equal(lock.packages["node_modules/clsx"].version, "2.1.1");
  assert.equal(lock.packages["node_modules/react-toastify/node_modules/clsx"], undefined);
});

test("installed ToastContainer exports are valid React elements and support server rendering", () => {
  // Unlike the static boundary tests, this imports and renders the real
  // installed dependency. It also checks the toast API used by login screens.
  const React = load("react") as typeof import("react");
  const { renderToString } = load("react-dom/server") as typeof import("react-dom/server");
  const { ToastContainer, toast } = load("react-toastify") as typeof import("react-toastify");

  assert.equal(typeof ToastContainer, "function");
  assert.equal(typeof toast.success, "function");
  assert.equal(typeof toast.error, "function");
  assert.doesNotThrow(() => renderToString(React.createElement(ToastContainer)));
});
