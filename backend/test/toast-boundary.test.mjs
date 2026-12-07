import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const app = fileURLToPath(new URL("../src/app/", import.meta.url));
const read = file => readFileSync(new URL(file, new URL("../src/app/", import.meta.url)), "utf8");

test("RootLayout does not import React-Toastify into the RSC/server module graph", () => {
  const layout = read("layout.tsx");
  assert.doesNotMatch(layout, /from [\"']react-toastify[\"']/);
  assert.match(layout, /import ClientToastContainer from [\"']\.\/ClientToastContainer[\"']/);
  assert.match(layout, /<ClientToastContainer\s*\/>/);
});

test("ToastContainer is mounted once through a client-only no-SSR boundary", () => {
  const layout = read("layout.tsx");
  const wrapper = read("ClientToastContainer.tsx");
  assert.match(wrapper, /^[\"']use client[\"'];/);
  assert.match(wrapper, /dynamic\([\s\S]*import\([\"']react-toastify[\"']\)[\s\S]*\{\s*ssr:\s*false\s*\}/);
  assert.match(wrapper, /return <ToastContainer\s*\/>/);
  assert.equal((layout.match(/<ClientToastContainer\s*\/>/g) || []).length, 1);
});

test("toast styles remain globally loaded (no duplicate client-only CSS import)", () => {
  const scss = readFileSync(fileURLToPath(new URL("../public/assets/scss/app.scss", import.meta.url)), "utf8");
  assert.match(scss, /react-toastify\/dist\/ReactToastify\.css/);
  assert.doesNotMatch(read("ClientToastContainer.tsx"), /ReactToastify\.css/);
});
