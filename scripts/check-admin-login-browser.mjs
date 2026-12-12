// Browser-level regression test for Next.js admin login and React-Toastify.
// Run against an isolated local/admin CI server. No real accounts, secrets,
// payment requests or database mutations. Only the login mutation is mocked.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright-core";

// Use the exact Next.js 'Local' origin; dev HMR rejects 127.0.0.1 cross-origin.
const origin = process.env.HIGHSTYLE_ADMIN_BROWSER_ORIGIN || "http://localhost:3001";
const evidenceDir = resolve(process.env.RUNNER_TEMP || "test-results", "highstyle-admin-browser");
await mkdir(evidenceDir, { recursive: true });

const errors = [];
let loginRequests = 0;
let browser;
let page;

try {
  const options = {
    headless: true,
    args: ["--disable-dev-shm-usage"],
    ...(process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: "chrome" }),
  };
  browser = await chromium.launch(options);
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on("pageerror", error => errors.push(`JavaScript exception: ${error.message}`));
  page.on("requestfailed", request => {
    const url = request.url();
    if (url.startsWith(origin) && url.includes("/_next/")) {
      errors.push(`Failed Next.js asset: ${url} (${request.failure()?.errorText || "unknown"})`);
    }
  });

  // Prevent a test credential from ever reaching a real API. All GraphQL
  // responses here deliberately reject authentication; no account is created.
  await page.route("**/api/graphql", async route => {
    if (route.request().method() !== "POST") {
      return route.fulfill({ status: 405, body: "POST only" });
    }
    const body = route.request().postDataJSON();
    if (body?.query?.includes("login")) loginRequests++;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        errors: [{ message: "HighStyle test: invalid credentials", extensions: { code: "UNAUTHENTICATED" } }],
        data: null,
      }),
    });
  });

  const response = await page.goto(`${origin}/auth/login`, {
    waitUntil: "domcontentloaded",
    timeout: 120000,
  });
  assert.equal(response?.status(), 200, "Admin login must serve HTTP 200");
  await page.getByRole("heading", { name: "Welcome to HighStyle." }).waitFor({ state: "visible", timeout: 60000 });
  assert.equal(await page.locator(".md-auth-brand").evaluate(el=>getComputedStyle(el).backgroundColor), "rgb(14, 14, 14)");
  assert.equal(await page.getByText(/Welcome to Multikart|Lorem Ipsum/).count(), 0);

  const email = page.locator("#exampleInputEmail1");
  const password = page.locator("#exampleInputPassword1");
  await email.waitFor({ state: "visible", timeout: 60000 });
  await password.waitFor({ state: "visible", timeout: 30000 });
  assert.equal(await password.getAttribute("type"), "password");

  // Server-rendered HTML can be visible before React event handlers hydrate.
  // Wait for React's attached click handler, not a fixed-time sleep or HTTP 200.
  await page.waitForFunction(() => {
    const node = document.querySelector(".input-group-text");
    return !!node && Object.keys(node).some(key =>
      key.startsWith("__reactProps$") && typeof node[key]?.onClick === "function"
    );
  }, null, { timeout: 45000 });

  // Prove hydration with an actual browser click; an HTTP 200 is insufficient.
  await page.locator(".input-group-text").click();
  assert.equal(await password.getAttribute("type"), "text", "Password visibility toggle must hydrate");
  await page.locator(".input-group-text").click();
  assert.equal(await password.getAttribute("type"), "password");

  await email.fill("highstyle-e2e@example.invalid");
  await password.fill("not-a-real-password-123");
  await page.getByRole("button", { name: "Login", exact: true }).click();

  // The rejection is intentionally mocked. Rendering this toast exercises the
  // precise runtime path that raised "Check the render method of N".
  await page.getByText("HighStyle test: invalid credentials", { exact: false })
    .waitFor({ state: "visible", timeout: 30000 });
  assert.ok(loginRequests > 0, "GraphQL login mutation was not sent to the same-origin proxy");
  assert.ok(new URL(page.url()).pathname.startsWith("/auth/login"), "Rejected login navigated away");
  assert.deepEqual(errors, [], `Client runtime errors: ${errors.join("; ")}`);

  await page.screenshot({ path: resolve(evidenceDir, "admin-login-passed.png"), fullPage: true });
  await writeFile(resolve(evidenceDir, "result.json"), JSON.stringify({
    passed: true,
    checks: ["login HTML 200", "email and password visible", "hydrated password toggle", "GraphQL login intercepted", "error toast visible", "no page exceptions", "no protected navigation"],
    browser: "Chromium",
    mode: "mocked rejection; no real authentication",
  }, null, 2));
  console.log("PASS: Real Chromium rendered and hydrated admin login, displayed toast, and rejected mock login without a runtime exception.");
} catch (error) {
  if (page) await page.screenshot({ path: resolve(evidenceDir, "admin-login-failed.png"), fullPage: true }).catch(() => {});
  await writeFile(resolve(evidenceDir, "result.json"), JSON.stringify({
    passed: false, error: error.message, pageErrors: errors,
  }, null, 2));
  console.error(`FAIL: Admin browser regression: ${error.message}`);
  if (errors.length) console.error(`Browser JS failures: ${errors.join(" | ")}`);
  process.exitCode = 1;
} finally {
  await browser?.close();
}
