import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
if (!process.env.PLAYWRIGHT_MODULE || !process.env.HIGHSTYLE_E2E_URL) throw new Error("Missing browser test configuration");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE);
const origin = new URL(process.env.HIGHSTYLE_E2E_URL).origin;
if (!origin.startsWith("http://127.0.0.1:")) throw new Error("Only local browser smoke tests are allowed");

const root = "frontend/test-results/browser-smoke";
await mkdir(root, { recursive: true });
const browser = await chromium.launch();
const checks = [];

async function assertNoOverflow(page, name) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 2, name + " overflows by " + overflow + "px");
}

try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 844 } });
    const page = await context.newPage();
    for (const [locale, url, dir] of [
      ["ar", "/ar/page/account/login", "rtl"],
      ["en", "/en/page/account/login", "ltr"],
      ["sv", "/sv/page/account/register", "ltr"]
    ]) {
      const response = await page.goto(origin + url, { waitUntil: "domcontentloaded", timeout: 30000 });
      assert.equal(response.status(), 200);
      assert.equal(await page.locator("html").getAttribute("lang"), locale);
      assert.equal(await page.locator("html").getAttribute("dir"), dir);
      await assertNoOverflow(page, locale + "/" + width);
      if (locale === "sv") await page.getByText("Skapa ditt konto").waitFor();
      checks.push({ page: url, viewport: width, passed: true });
    }
    await page.screenshot({ path: root + "/account-" + width + ".png", fullPage: true });
    await context.close();
  }

  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const userId = "a".repeat(24);
  await context.addInitScript(user => {
    localStorage.setItem("customerDetail", JSON.stringify({ id: user, firstname: "Test" }));
  }, userId);
  const page = await context.newPage();
  const responseHeaders = {
    "content-type": "application/json",
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    "access-control-allow-methods": "POST,OPTIONS",
    "access-control-allow-headers": "content-type,authorization,apollo-require-preflight"
  };
  await page.route("**/graphql", async route => {
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: responseHeaders, body: "" });
    }
    const query = route.request().postDataJSON()?.query || "";
    const data = query.includes("checkoutPreferences") ?
      { checkoutPreferences: { analytics: false, reminders: false } } :
      query.includes("getCart") ?
      { getCart: {
        id: "b".repeat(24), userId, totalAmount: 12.5,
        products: [{ _id: "c".repeat(24), ProductID: "d".repeat(24),
          title: "Synthetic showroom item", quantity: 1, totalAmount: 12.5,
          price: 12.5, color: "", size: "M", image: "/assets/images/icon-empty-cart.png" }]
      } } : {};
    await route.fulfill({ status: 200, headers: responseHeaders, body: JSON.stringify({ data }) });
  });

  const cartResponse = await page.goto(origin + "/en/page/account/cart", { waitUntil: "domcontentloaded" });
  assert.equal(cartResponse.status(), 200);
  const button = page.locator('[data-testid="checkout-submit"]');
  await button.waitFor({ timeout: 30000 });
  await button.click();
  const fields = { street: "1 Test Street", city: "Stockholm", state: "Stockholm", postalCode: "11122", country: "Sweden" };
  for (const [name, value] of Object.entries(fields)) {
    await page.locator('input[name="' + name + '"]').fill(value);
  }
  await assertNoOverflow(page, "mobile delivery");
  await page.screenshot({ path: root + "/delivery-mobile.png", fullPage: true });
  await button.click();
  await page.getByText("Your delivery details").waitFor();
  assert.equal(await button.isDisabled(), true);
  await assertNoOverflow(page, "mobile payment review");
  const circles = await page.locator('.hs-progress-number, .hs-progress-button > span:first-child').evaluateAll(nodes =>
    nodes.map(node => { const rect = node.getBoundingClientRect(); return { width: rect.width, height: rect.height }; }));
  assert.equal(circles.length, 4);
  for (const circle of circles) assert.ok(Math.abs(circle.width - circle.height) <= 2, "Progress badge must be circular");
  const skipClip = await page.locator(".hs-skip").evaluate(node => getComputedStyle(node).clipPath);
  assert.ok(skipClip.startsWith("inset(100%"), "Skip link should only appear when keyboard-focused");
  const stageColor = await page.locator('.hs-checkout-progress li[aria-current="step"] .hs-progress-label > span:last-child').evaluate(node => getComputedStyle(node).color);
  assert.notEqual(stageColor, "rgb(255, 255, 255)", "Active stage label must have readable contrast");
  await page.screenshot({ path: root + "/payment-review-mobile.png", fullPage: true });
  checks.push({ page: "mock review → delivery → payment", passed: true, paymentAttempted: false });
  await context.close();
  console.log(JSON.stringify({ kind: "synthetic-browser-smoke", status: "PASS", checks }));
} finally {
  await browser.close();
}
