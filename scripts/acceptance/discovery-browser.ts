import assert from "node:assert/strict";
import { resolve } from "node:path";
import type { Page } from "playwright-core";
import { assertArabicViewport } from "./cart-browser.ts";

// The last three products each violate exactly one part of the submitted query.
export const discoveryFixtures = [
  { price: 89, deliveryDays: 2, rainproof: true, colors: ["Blue"] },
  { price: 109, deliveryDays: 3, rainproof: true, colors: ["Red"] },
  { price: 99, deliveryDays: 4, rainproof: true, colors: ["Black"] },
  { price: 95, deliveryDays: 2, rainproof: false, colors: ["White"] },
  { price: 120, deliveryDays: 1, rainproof: true, colors: ["Green"] },
].map((item, index) => ({
  ...item, title: `Running Shoes 0${index + 1}`, SKU: `DISCOVERY-${index + 1}`,
  sizes: [String(38 + index)], stockQuantity: 8, status: "Available" as const,
}));

export async function setSearchAttributes(admin: Page) {
  assert.equal(await admin.locator("#deliveryDays").inputValue(), "");
  assert.equal(await admin.locator("#rainproof").inputValue(), "");
  await admin.locator("#deliveryDays").fill("0");
  await admin.locator("#rainproof").selectOption("false");
}

export async function checkDiscovery(page: Page, directory: string, mark: (check: string) => void) {
  await page.goto("http://localhost:3000/ar/shop", { waitUntil: "domcontentloaded", timeout: 90000 });
  const collection = page.locator('#collection[aria-busy="false"]');
  const cards = collection.getByTestId("product-card");
  const shoes = (index: number) => cards.filter({ hasText: discoveryFixtures[index].title });
  const compare = (index: number) => shoes(index).getByTestId("compare-product");
  const reasons = collection.getByTestId("relaxation");
  const aside = collection.locator('aside[aria-label="مقارنة"]');
  const table = aside.getByRole("table");

  await cards.nth(discoveryFixtures.length).waitFor();
  const query = page.locator("#catalog-query");
  await query.fill("حذاء جري مقاوم للمطر تحت 120 دولار يصل خلال 3 أيام");
  await query.press("Enter");
  await cards.nth(2).waitFor({ state: "detached" });
  await shoes(0).waitFor();
  await shoes(1).waitFor();
  assert.equal(await cards.count(), 2);
  assert.equal(await reasons.count(), 0);
  mark("Arabic compound search matches English products, enforcing strict price, rain protection and delivery");

  await collection.getByTestId("edit-filters").click();
  const editor = page.getByRole("dialog");
  const maximum = editor.locator('[name="maxPrice"]');
  assert.equal(await maximum.inputValue(), "120");
  await maximum.fill("80");
  await editor.locator('button[type="submit"]').click();
  await reasons.first().waitFor();
  assert.equal(await reasons.count(), await cards.count());
  assert.ok((await reasons.first().innerText()).trim());
  await page.screenshot({ path: resolve(directory, "discovery-alternatives-ar.png"), fullPage: true });
  mark("Editing a parsed price produces available alternatives with an explanation on each card");

  await collection.getByTestId("clear-discovery").click();
  await cards.nth(discoveryFixtures.length).waitFor();
  assert.equal(await reasons.count(), 0);
  await compare(0).click();
  await aside.waitFor();
  assert.equal(await table.count(), 0);
  await compare(1).click();
  await table.waitFor();
  const labels = await table.getByRole("rowheader").allTextContents();
  assert.deepEqual(labels.sort(), ["السعر", "التوصيل المتوقع", "الألوان", "المقاسات"].sort());
  await assertArabicViewport(page);
  await page.screenshot({ path: resolve(directory, "discovery-compare-mobile-ar.png") });

  await page.setViewportSize({ width: 1280, height: 900 });
  await compare(2).click();
  await compare(3).click();
  assert.equal(await table.getByRole("link").count(), 4);
  assert.ok(await compare(4).isDisabled());
  assert.equal(await compare(0).getAttribute("aria-pressed"), "true");
  await page.screenshot({ path: resolve(directory, "discovery-compare-desktop-ar.png") });
  await aside.getByRole("button", { name: "مسح الكل" }).click();
  await aside.waitFor({ state: "detached" });
  assert.ok(await compare(4).isEnabled());
  mark("Inline comparison shows only differences on mobile, caps selection at four and releases it on clear");
}
