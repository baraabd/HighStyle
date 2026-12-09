import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = file => readFileSync(new URL(file, import.meta.url), "utf8");

test("Maison portal registry is explicit, immutable reference-only and HTTPS", () => {
  const registry = read("../src/maison/portalRegistry.ts");
  const links = [...registry.matchAll(/previewUrl:\s*"(https:\/\/[^"]+)"/g)].map(x => x[1]);
  assert.equal(links.length, 6);
  assert.equal(new Set(links).size, links.length);
  for (const link of links) assert.equal(new URL(link).protocol, "https:");
  assert.equal((registry.match(/integrationStage:\s*"reference-only"/g)||[]).length, links.length);
  assert.doesNotMatch(registry, /SECRET|TOKEN|PASSWORD|apiKey/);
});

test("preview links cannot masquerade as authenticated HighStyle features", () => {
  const page = read("../src/app/[lng]/(MainBody)/maison-platform/page.tsx");
  assert.match(page, /غير موصولة بخدمات HighStyle/);
  assert.match(page, /noopener noreferrer/);
  assert.match(page, /rel="noopener noreferrer"/);
  assert.match(page, /robots: \{ index: false/);
  assert.doesNotMatch(page, /localStorage|document\.cookie|Bearer|Authorization/);
});

test("the 10-sprint program retains closed release gates", () => {
  const program = read("../../docs/MAISON_HIGHSTYLE_10_SPRINT_PROGRAM.md");
  for (let n=1;n<=10;n++) assert.match(program,new RegExp(`Sprint ${String(n).padStart(2,"0")}`));
  assert.match(program, /NO-GO/);
  assert.match(program, /Stripe test/i);
  assert.match(program, /rollback/i);
});

