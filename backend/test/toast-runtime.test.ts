import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const load = createRequire(import.meta.url);
const backend = new URL("../", import.meta.url);

test("React, React DOM and Toastify use their exact compatible releases throughout the install", () => {
  const pkg = JSON.parse(readFileSync(new URL("package.json", backend), "utf8"));
  const lock = JSON.parse(readFileSync(new URL("package-lock.json", backend), "utf8"));
  for (const [name, major] of [["react", "19"], ["react-dom", "19"], ["react-toastify", "11"]]) {
    const version: string = pkg.dependencies[name];
    assert.match(version, /^\d+\.\d+\.\d+$/);
    assert.equal(version.split(".")[0], major);
    assert.equal(lock.packages[""].dependencies[name], version);
    assert.equal(lock.packages["node_modules/" + name].version, version);
    const copies = Object.keys(lock.packages).filter(p => p.endsWith("node_modules/" + name));
    assert.deepEqual(copies, ["node_modules/" + name]);
  }
  assert.equal(pkg.dependencies.react, pkg.dependencies["react-dom"]);
  const toast = lock.packages["node_modules/react-toastify"];

  assert.equal(toast.dependencies.clsx, "^2.1.1");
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
