import assert from "node:assert/strict";
import { resolve } from "node:path";
import type { Locator, Page } from "playwright-core";

export async function assertArabicViewport(store: Page) {
  assert.equal(await store.locator("html").getAttribute("dir"), "rtl");
  assert.ok(await store.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2),
    `Arabic mobile page overflows: ${new URL(store.url()).pathname}`);
}

/** Reopen the real staff editor so a previous success toast cannot satisfy the next save. */
export async function editConnectedProduct(
  admin: Page, id: string, title: string, field: "name" | "price", value: string,
  editAttributes?: (page: Page) => Promise<void>,
) {
  await admin.goto(`http://localhost:3001/en/products/physical/add-product?id=${id}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await admin.waitForFunction(expected => document.querySelector<HTMLInputElement>('[name="product_name"]')?.value === expected, title);
  assert.equal(await admin.locator('[name="product_stockquantity"]').inputValue(), "12");
  await admin.locator(`[name="product_${field}"]`).fill(value);
  await editAttributes?.(admin);
  await admin.getByTestId("save-physical-product").click();
  await admin.getByText("Product updated successfully.", { exact: false }).waitFor();
}

const deliveryWindows = { home: "3–5", pickup: "2–4", express: "1–2" };
type DeliveryMethod = keyof typeof deliveryWindows;
const radio = (method: DeliveryMethod) => `input[type="radio"][value="${method}"]`;

async function chooseDelivery(scope: Locator, method: DeliveryMethod) {
  await scope.locator(`label:has(${radio(method)})`).click();
  assert.ok(await scope.locator(radio(method)).isChecked(), `Delivery option ${method} did not become selected`);
}

export async function checkCartAndSave(store: Page, accessory: string, evidence: string) {
  const cart = store.locator("main");
  const bar = cart.getByRole("progressbar");
  const progress = async () => Number(await bar.getAttribute("aria-valuenow"));
  const estimate = (amount: number) => cart.getByTestId("delivery-estimate")
    .filter({ hasText: new RegExp(`\\b${amount}\\.00\\b`) }).waitFor();
  await estimate(28);
  for (const [method, days] of Object.entries(deliveryWindows)) {
    await cart.getByRole("radio", { name: new RegExp(days + " business days") }).and(cart.locator(`[value="${method}"]`)).waitFor({ state: "attached" });
  }
  assert.match(await bar.getAttribute("aria-valuetext") ?? "", /80\.00.*free standard shipping/i);
  await chooseDelivery(cart, "pickup");
  await estimate(24);
  await chooseDelivery(cart, "express");
  await estimate(38);
  await store.reload({ waitUntil: "domcontentloaded" });
  await estimate(38);
  assert.ok(await cart.locator(radio("express")).isChecked(), "Express was lost on reload");
  const initial = await progress();
  await cart.getByRole("button", { name: /^Increase quantity:/ }).click();
  await estimate(58);
  assert.ok(await progress() > initial, "Increasing quantity must raise reward progress");
  await cart.getByRole("button", { name: /^Decrease quantity:/ }).click();
  await estimate(38);
  assert.equal(await progress(), initial);
  await chooseDelivery(cart, "home");
  await estimate(28);
  const suggestion = cart.getByTestId("cart-suggestion");
  await suggestion.getByText(accessory, { exact: true }).waitFor();
  assert.equal(await suggestion.count(), 1);
  await store.screenshot({ path: resolve(evidence, "cart-desktop-en.png"), fullPage: true });
  await cart.getByTestId("add-suggestion").click();
  await estimate(100);
  assert.match(await bar.getAttribute("aria-valuetext") ?? "", /100\.00.*gift/i);
  await suggestion.waitFor({ state: "hidden" });
  await chooseDelivery(cart, "express");
  await estimate(110);
  await cart.getByRole("button", { name: `Remove: ${accessory}`, exact: true }).click();
  await estimate(38);
  await cart.getByTestId("save-for-later").click();
  await cart.getByTestId("restore-saved").waitFor();
  assert.equal(await cart.getByTestId("price-drop").count(), 0);
  assert.equal(await cart.getByTestId("checkout-submit").isVisible(), false);
}

export async function restoreInMobileCart(store: Page, evidence: string) {
  const trigger = store.getByTestId("mini-cart-trigger");
  const drawer = store.getByRole("dialog");
  await trigger.focus();
  await store.keyboard.press("Enter");
  await drawer.getByTestId("price-drop").waitFor();
  assert.ok(await drawer.evaluate(element => element.contains(document.activeElement)));
  await store.keyboard.press("Escape");
  await drawer.waitFor({ state: "hidden" });
  await store.locator('[data-testid="mini-cart-trigger"]:focus').waitFor();
  await trigger.click();
  await drawer.getByTestId("restore-saved").click();
  await drawer.getByTestId("save-for-later").waitFor();
  assert.ok(await drawer.locator(radio("express")).isChecked(), "The drawer did not retain the full cart's delivery selection");
  await chooseDelivery(drawer, "pickup");
  assert.ok(await drawer.evaluate(element => element.scrollWidth <= element.clientWidth + 2), "Mobile drawer overflows");
  await store.screenshot({ path: resolve(evidence, "mini-cart-mobile-ar.png") });
  await drawer.getByTestId("view-cart").click();
  await store.waitForURL(url => url.pathname === "/ar/page/account/cart");
  await store.getByTestId("cart-checkout").waitFor();
  await store.locator(`main ${radio("pickup")}:checked`).waitFor({ state: "attached" });
  await assertArabicViewport(store);
  await store.screenshot({ path: resolve(evidence, "cart-mobile-ar.png"), fullPage: true });
}
