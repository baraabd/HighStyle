import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("the storefront loads the shared typefaces before its layout and theme", () => {
  const app = read("../pages/_app.tsx");
  assert.match(app, /shared\/maison\.css[\s\S]*styles\/storefront\.css[\s\S]*styles\/maison-editorial\.css/);
  assert.doesNotMatch(read("../pages/_document.tsx"), /fonts\.(googleapis|gstatic)\.com/);
  const faces = read("../../shared/maison.css").match(/@font-face\s*\{[^}]+\}/g) ?? [];
  assert.ok(faces.length >= 3);
  for (const face of faces) {
    assert.match(face, /font-display:\s*swap/);
    const asset = face.match(/url\(["']\.\/(fonts\/[\w-]+\.woff2)["']\)/)?.[1];
    assert.ok(asset);
    const bytes = readFileSync(new URL("../../shared/" + asset, import.meta.url));
    assert.equal(bytes.toString("ascii", 0, 4), "wOF2");
  }
});
test("the theme preserves mobile, keyboard, Arabic and reduced-motion styles", () => {
  const css = read("../styles/maison-editorial.css");
  for (const token of [":focus-visible", ":lang(ar)", "prefers-reduced-motion", ".hs-product-card", "max-width: 760px"]) {
    assert.ok(css.includes(token), token);
  }
  assert.doesNotMatch(read("../styles/storefront.css"), /\.hs-account-link\s*\{\s*display:\s*none/);
});

test("shared text, controls and focus colors contrast with the surfaces they use", () => {
  const css = read("../../shared/maison.css");
  const tokens = new Map(Array.from(css.matchAll(/--maison-([\w-]+):\s*#([0-9a-f]{6});/gi), m => [m[1], m[2]] as const));
  tokens.set("white", "FFFFFF");
  function luminance(key: string) {
    const hex = tokens.get(key);
    assert.ok(hex, key);
    const [r, g, b] = [0, 2, 4].map(i => {
      const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
      return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
    });
    return .2126 * r + .7152 * g + .0722 * b;
  }
  function check(foreground: string, background: string, minimum = 4.5) {
    const a = luminance(foreground), b = luminance(background);
    const ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    assert.ok(ratio >= minimum, `${foreground} on ${background} has contrast ${ratio.toFixed(2)}`);
  }
  for (const surface of ["white", "paper", "sand"]) {
    for (const text of ["ink", "muted", "wine", "deep", "bronze", "success", "error"]) check(text, surface);
    check("control", surface, 3);
  }
  for (const surface of ["wine", "deep"]) check("gold", surface);
});
test("cart, search and product detail remain real application integrations", () => {
  const header = read("../components/storefront/StoreHeader.tsx");
  const card = read("../components/storefront/ProductCard.tsx");
  assert.match(header, /GET_CART/);
  assert.match(header, /router\.push/);
  assert.match(card, /availableUnits/);
  assert.match(card, /data-testid="add-to-cart"/);
});
