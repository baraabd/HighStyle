import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const stylesheet = readFileSync(new URL("../styles/experience.css", import.meta.url), "utf8");

function luminance(hex: string) {
  function linear(offset: number) {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
  }
  return .2126 * linear(0) + .7152 * linear(2) + .0722 * linear(4);
}

for (const theme of ["[data-maison]", '[data-theme="dark"]']) {
  test("normal text, actions and focus remain distinct in " + theme, () => {
    const block = stylesheet.split(".hs-site" + theme + " {")[1]?.split("}")[0];
    assert.ok(block);
    const palette = new Map(Array.from(block.matchAll(/--hs-([a-z-]+):\s*#([a-f0-9]{6});/gi),
      match => [match[1], luminance(match[2])] as const));
    function contrast(a: string, b: string, minimum: number) {
      const first = palette.get(a);
      const second = palette.get(b);
      assert.ok(first !== undefined && second !== undefined);
      const ratio = (Math.max(first, second) + .05) / (Math.min(first, second) + .05);
      assert.ok(ratio >= minimum, a + " on " + b + " measures " + ratio.toFixed(2));
    }
    for (const surface of ["paper", "panel", "sand"]) {
      for (const ink of ["ink", "muted", "accent", "brass", "error"]) contrast(ink, surface, 4.5);
      contrast("focus", surface, 3);
    }
    for (const state of ["accent", "hover"]) contrast("on-accent", state, 4.5);
  });
}
