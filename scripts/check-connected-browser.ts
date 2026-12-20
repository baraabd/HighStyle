import { assertTestServer, demoCiTarget } from "../API/shared/demo-ci-target.ts";
import { waitForLoginHydration } from "./browser-login.ts";
/** Real local Next.js + API + MongoDB acceptance. Never targets a hosted deployment. */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, writeFile, copyFile, unlink, readFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium, type BrowserContext, type Page } from "playwright-core";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(resolve(root, "API/package.json"));
const mongoose: typeof import("mongoose") = require("mongoose"), bcrypt: typeof import("bcryptjs") = require("bcryptjs");
const { z }: typeof import("zod") = require("zod");
const identity = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i) });
const proxyResponse = z.object({
  currentCustomer: identity.optional(), me: identity.optional(), logout: z.literal(true).optional(),
  getCart: z.object({ totalAmount: z.number(), products: z.array(z.object({
    quantity: z.number().int().positive(), title: z.string(),
  })).nonempty() }).optional(),
});
const uri = demoCiTarget(process.env, "browser");
if (!uri) throw Error("Connected browser acceptance requires the isolated test runner or GitHub CI profile");
const evidence = resolve(process.env.RUNNER_TEMP || "test-results", "highstyle-connected-browser");
const children: import("node:child_process").ChildProcess[] = [], errors: string[] = [], logs: string[] = [], checks: string[] = [];
const owner = randomUUID(), password = randomBytes(30).toString("base64url");
const jwtSecret = randomBytes(48).toString("hex");
const email = `admin-${owner}@example.invalid`, customerEmail = `customer-${owner}@example.invalid`;
const filenames = [1, 2].map(index => `ci-browser-${owner}-${index}.jpg`);
const imageFiles = filenames.map(name => resolve(root, "API/uploads", name));
const images = filenames.map(name => "/uploads/" + name);
let db, owned = false, browser, admin, store;
const mark = (name: string) => { checks.push(name); console.log("PASS: " + name); };
const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: "development", APP_ENV: "development", MONGODB_ATLAS: uri, JWT_SECRET: jwtSecret, PORT: "2024", API_BIND_HOST: "127.0.0.1", PAYMENTS_ENABLED: "false", STRIPE_MODE: "test", LIVE_PAYMENTS_APPROVED: "false", STRIPE_SECRET_KEY: "", STRIPE_WEBHOOK_SECRET: "", OPENAI_API_KEY: "", MAISON_PRODUCT_AI_ENABLED: "false", COOKIE_SECURE: "false", COOKIE_SAME_SITE: "lax", COOKIE_DOMAIN: "", CORS_ALLOWED_ORIGINS: "http://localhost:3000,http://localhost:3001", API_ORIGIN: "http://127.0.0.1:2024", NEXT_PUBLIC_GRAPHQL_ENDPOINT: "/api/graphql", NEXT_PUBLIC_CHECKOUT_ENABLED: "false", NEXT_PUBLIC_PAYMENT_MODE: "test", NEXT_PUBLIC_MERCHANT_ORIGIN: "http://localhost:3001", NEXT_TELEMETRY_DISABLED: "1", SMTP_HOST: "", USER_EMAIL: "" };
const built = process.env.HIGHSTYLE_ISOLATED_BUILT === "true" && Boolean(process.env.HIGHSTYLE_ISOLATED_PATH);
function start(directory: string, args: string[]) {
  const childEnv = built && directory !== "API" ? { ...env, NODE_ENV: "production" } : env;
  const child = spawn(process.execPath, args, { cwd: resolve(root, directory), env: childEnv, stdio: ["ignore", "pipe", "pipe"] });
  children.push(child); child.on("error", error => errors.push(`Service ${directory}: ${"code" in error ? error.code : "unknown"}`));
  for (const stream of [child.stdout, child.stderr]) stream.on("data", data => { logs.push(`${directory}: ${data}`); if (logs.length > 200) logs.shift(); });
  return child;
}
async function ready(url: string, child: ReturnType<typeof start>) {
  for (let attempt = 0; attempt < 120; attempt++) {
    if (child.exitCode !== null) throw Error(`Local service exited: ${url}`);
    try { if ((await fetch(url, { signal: AbortSignal.timeout(4000) })).status === 200) return; } catch (_) {}
    await sleep(1000);
  }
  throw Error(`Local readiness failed: ${url}`);
}
async function query(context: BrowserContext, origin: string, client: string, document: string, variables: Record<string,unknown> = {}) {
  const response = await context.request.post(origin + "/api/graphql", { headers: { "X-HighStyle-Client": client }, data: { query: document, variables } });
  assert.equal(response.status(), 200);
  const result = z.object({ data: proxyResponse, errors: z.never().optional() }).parse(await response.json());
  return result.data;
}
async function checkCatalogPhoto(page: Page, path: string) {
  await page.getByTestId("product-card").first().locator("img").first().scrollIntoViewIfNeeded();
  await page.waitForFunction(expected => {
    const image = document.querySelector('[data-testid="product-card"] img');
    return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 100 && new URL(image.currentSrc).pathname === expected;
  }, path);
}
async function checkCatalogSearch(page: Page, productId: string) {
  const search = page.locator("#store-search");
  await search.fill("Connected");
  await page.locator(`[role="option"][data-product-id="${productId}"]`).waitFor();
  await search.press("ArrowDown");
  assert.equal(await search.getAttribute("aria-activedescendant"), "match-0");
  await search.press("Escape");
  assert.equal(await search.getAttribute("aria-expanded"), "false");
  await search.press("Enter");
  await page.waitForURL(url => url.searchParams.get("q") === "Connected");
  await page.getByTestId("clear-filters").waitFor();
  await page.getByTestId("catalog-filters").click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('[name="minPrice"]').fill("19");
  await dialog.locator('[name="maxPrice"]').fill("20");
  await dialog.locator('[name="minRating"]').selectOption("4");
  await dialog.locator('[name="inStock"]').check();
  await dialog.locator('[name="onSale"]').check();
  const filteredQuery = z.object({
    query: z.string().includes("StorePhysicalCatalog"),
    variables: z.object({
      search: z.literal("Connected"), minPrice: z.literal(19), maxPrice: z.literal(20),
      minRating: z.literal(4), inStock: z.literal(true), onSale: z.literal(true),
    }),
  });
  const [response] = await Promise.all([
    page.waitForResponse(result => result.url().endsWith("/api/graphql") && result.request().method() === "POST" &&
      filteredQuery.safeParse(result.request().postDataJSON()).success),
    dialog.getByTestId("apply-filters").click(),
  ]);
  z.object({ data: z.object({ results: z.object({ total: z.literal(1) }) }) }).parse(await response.json());
  await dialog.waitFor({ state: "hidden" });
  await page.getByTestId("clear-filters").click();
  await page.getByTestId("clear-filters").waitFor({ state: "hidden" });
  mark("Instant suggestions and submitted filters find the reviewed, available product by sale price");
}
try {
  await mkdir(evidence, { recursive: true });
  await mongoose.connect(uri, { autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 10000 });
  db = mongoose.connection.db; assert.ok(db);
  await assertTestServer(db.admin(), process.env, "browser");
  const hello = await db.admin().command({ hello: 1 }); assert.equal(hello.isWritablePrimary, true); assert.equal(hello.setName, "rs0"); assert.deepEqual(hello.hosts, ["127.0.0.1:27017"]);
  assert.equal((await db.listCollections({}, { nameOnly: true }).toArray()).length, 0, "Refusing an existing browser database");
  await db.collection<{_id:string}>("ci_lease").insertOne({ _id: owner }); owned = true;
  const Company: typeof import("../API/Model/companyModel.js") = require("./dist/Model/companyModel");
  const User: typeof import("../API/Model/userModel.js") = require("./dist/Model/userModel");
  const Permission: typeof import("../API/Model/permissionModel.js") = require("./dist/Model/permissionModel");
  const Category: typeof import("../API/Model/categoryModel.js") = require("./dist/Model/categoryModel");
  const Subcategory: typeof import("../API/Model/subCategoryModel.js") = require("./dist/Model/subCategoryModel");
  const Product: typeof import("../API/Model/physicalProductModel.js") = require("./dist/Model/physicalProductModel");
  const Review: typeof import("../API/Model/reviewModel.js") = require("./dist/Model/reviewModel");
  for (const Model of Object.values(mongoose.models)) { await Model.createCollection(); await Model.createIndexes(); }
  const company = await Company.create({ name: `Browser ${owner}` });
  const { PERMISSION_MATRIX }: {PERMISSION_MATRIX:Record<string,string[]>} = require("./dist/scripts/bootstrap-local-admin");
  const permissions = await Permission.insertMany(Object.entries(PERMISSION_MATRIX).flatMap(([module, names]) => names.map(name => ({ module, name }))));
  const staff = await User.create({ email, firstname: "Browser", lastname: "Admin", role: "Admin", company: company._id, permissions: permissions.map(permission => permission._id), password: await bcrypt.hash(password, 10) });
  env.PLATFORM_ADMIN_IDS = String(staff._id);
  const category = await Category.create({ name: "Browser collection", type: "Physical", description: "CI collection", company: company._id });
  const sub = await Subcategory.create({ name: "Browser category", type: "Physical", description: "CI subcategory", category_id: category._id, company: company._id });
  await mkdir(resolve(root, "API/uploads"), { recursive: true });
  for (const [index, path] of imageFiles.entries()) await copyFile(resolve(root, `frontend/public/assets/images/pro3/${index + 1}.jpg`), path);
  const product = await Product.create({ title: "Connected browser product", description: "Real browser integration fixture", SKU: "BROWSER-001", price: 25, discount: 20, stockQuantity: 12, status: "Available", category: category._id, subcategory: sub._id, company: company._id, colors: ["Navy"], sizes: ["M"], tags: ["browser"], metaTitle: "Browser product", metaDescription: "Browser integration product", images });
  const api = start("API", ["dist/server.js"]); await ready("http://127.0.0.1:2024/health/ready", api);
  const next = ["node_modules/next/dist/bin/next", ...(built ? ["start"] : ["dev", "--webpack"]), "-H", "127.0.0.1", "-p"];
  const front = start("frontend", [...next, "3000"]);
  const back = start("backend", [...next, "3001"]);
  await Promise.all([ready("http://localhost:3000/en", front), ready("http://localhost:3001/auth/login", back)]);
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN, args: ["--disable-dev-shm-usage"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
  if (process.env.HIGHSTYLE_ISOLATED_PATH) {
    const origins = new Set(["http://localhost:3000", "http://localhost:3001"]);
    await context.route("**/*", route => origins.has(new URL(route.request().url()).origin)
      ? route.continue() : route.abort("blockedbyclient"));
  }
  const expectedPhoto = await readFile(imageFiles[0]);
  for (const origin of ["http://localhost:3000", "http://localhost:3001"]) {
    const response = await context.request.get(origin + images[0], { maxRedirects: 0 });
    assert.equal(response.status(), 200, "Product image must not redirect to a locale or login page");
    assert.match(response.headers()["content-type"] || "", /^image\/jpeg/);
    assert.deepEqual(await response.body(), expectedPhoto, "Both applications must serve the original uploaded photo");
  }
  mark("Original uploaded photo is served byte-for-byte through both application proxies without redirects");
  const watch = (page: Page) => page.on("pageerror", error => {
    errors.push(new URL(page.url()).pathname + " — " + error.message);
  });
  admin = await context.newPage(); watch(admin);
  await admin.goto("http://localhost:3001/auth/login", { waitUntil: "domcontentloaded", timeout: 120000 });
  await waitForLoginHydration(admin);
  await admin.locator("#exampleInputEmail1").fill(email); await admin.locator("#exampleInputPassword1").fill(password);
  await Promise.all([admin.waitForURL(/\/(en|ar)\/dashboard/, { timeout: 90000 }), admin.getByRole("button", { name: "Login", exact: true }).click()]);
  await admin.goto("http://localhost:3001/en/merchant", { waitUntil: "domcontentloaded", timeout: 90000 });
  await admin.getByRole("heading", { name: product.title, exact: true }).waitFor({ timeout: 90000 }); mark("Authenticated admin login and company merchant catalog");
  await admin.goto(`http://localhost:3001/en/products/physical/add-product?id=${product._id}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await admin.waitForFunction(() => document.querySelector<HTMLInputElement>('[name="product_name"]')?.value === "Connected browser product");
  const title = "Connected browser product edited";
  await admin.locator('[name="product_name"]').fill(title);
  await admin.locator('[name="product_stockquantity"]').waitFor();
  assert.equal(await admin.locator('[name="product_stockquantity"]').inputValue(), "12");
  await admin.getByTestId("save-physical-product").click();
  await admin.getByText("Product updated successfully.", { exact: false }).waitFor({ timeout: 30000 });
  assert.equal((await Product.findById(product._id).orFail()).title, title); mark("Existing product editor saves numeric discount and correct on-hand stock");
  store = await context.newPage(); watch(store);
  await store.goto("http://localhost:3000/en/page/account/register", { waitUntil: "domcontentloaded", timeout: 90000 });
  await store.locator('[data-testid="register-form"][data-ready="true"]').waitFor();
  const merchantLink = store.getByRole("link", { name: "Merchant portal", exact: true });
  assert.equal(await merchantLink.getAttribute("href"), "http://localhost:3001/en/merchant");
  mark("Hydrated storefront retains the merchant link configured at build time");
  for (const [name, value] of Object.entries({ firstname: "Browser", lastname: "Customer", email: customerEmail, password })) await store.locator(`[name="${name}"]`).fill(value);
  await Promise.all([store.waitForURL(/\/page\/account\/login/, { timeout: 90000 }), store.locator('[data-testid="register-form"] button[type="submit"]').click()]);
  await store.locator('[data-testid="login-form"][data-ready="true"]').waitFor();
  await store.locator('[name="email"]').fill(customerEmail); await store.locator('[name="password"]').fill(password);
  await Promise.all([store.waitForURL(url => !url.pathname.includes("/login"), { timeout: 90000 }), store.locator('[data-testid="login-form"] button[type="submit"]').click()]);
  const customer = (await query(context, "http://localhost:3000", "storefront", "{currentCustomer{id}}")).currentCustomer;
  assert.ok(customer);
  assert.equal((await query(context, "http://localhost:3001", "admin", "{me{id}}")).me?.id, String(staff._id));
  mark("Customer registration/login through storefront proxy preserves simultaneous staff session");
  await store.goto(`http://localhost:3000/en/product-details/${product._id}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await store.getByRole("heading", { name: title, exact: true }).waitFor();
  await store.getByRole("button", { name: "Navy", exact: true }).click(); await store.getByRole("button", { name: "M", exact: true }).click();
  await store.getByTestId("buy-now").click(); await store.waitForURL(/\/page\/account\/cart/, { timeout: 30000 });
  await store.getByText(title, { exact: true }).first().waitFor();
  const readCart = async () => (await query(context, "http://localhost:3000", "storefront", "query($id:ID!){getCart(userId:$id){totalAmount products{quantity title}}}", { id: customer.id })).getCart;
  const cart = await readCart();
  assert.ok(cart);
  assert.equal(cart.totalAmount, 20); assert.equal(cart.products[0].title, title); mark("Edited product is visible to the customer and real cart uses server-discounted price");
  await store.evaluate(() => localStorage.removeItem("customerDetail")); await store.reload({ waitUntil: "domcontentloaded" });
  await store.getByText(title, { exact: true }).first().waitFor(); mark("Customer session recovers from server after local display storage is cleared");
  await Review.create({ productId: product._id, userId: new mongoose.Types.ObjectId(customer.id), rating: 4, comment: "Good fit" });
  await store.setViewportSize({ width: 390, height: 844 });
  await store.goto("http://localhost:3000/ar", { waitUntil: "domcontentloaded", timeout: 90000 });
  await store.getByTestId("product-card").first().waitFor();
  await checkCatalogPhoto(store, images[0]);
  mark("Mobile product image actually decodes from the uploaded file, not the fallback placeholder");
  assert.equal(await store.locator("html").getAttribute("dir"), "rtl");
  assert.equal(await store.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2), true); mark("Arabic mobile storefront renders right-to-left without horizontal overflow");
  await store.screenshot({ path: resolve(evidence, "storefront-mobile-ar.png"), fullPage: true });
  await checkCatalogSearch(store, String(product._id));
  const card = store.getByTestId("product-card").first();
  assert.match(await card.getByTestId("discount-badge").innerText(), /20%/);
  await card.getByRole("img", { name: /4\.0\/5/ }).waitFor();
  await card.getByTestId("thumbnail").nth(1).click();
  await checkCatalogPhoto(store, images[1]);
  mark("Sale badge shows the actual discount and the second thumbnail opens its uploaded photo");
  await card.getByTestId("choose-options").click();
  const options = store.getByRole("dialog");
  for (const choice of ["Navy", "M"]) assert.equal(await options.getByRole("button", { name: choice, exact: true }).getAttribute("aria-pressed"), "true");
  await options.getByTestId("add-to-cart").click();
  await options.waitFor({ state: "hidden" });
  const updatedCart = await readCart();
  assert.ok(updatedCart);
  assert.equal(updatedCart.totalAmount, 40);
  assert.equal(updatedCart.products.reduce((quantity, line) => quantity + line.quantity, 0), 2);
  mark("Quick add selects the only available variants and persists the second discounted unit");
  assert.ok((await query(context, "http://localhost:3000", "storefront", "mutation{logout}")).logout);
  const cookies = await context.cookies(); assert.ok(!cookies.some(cookie => cookie.name === "hs_customer_token")); assert.ok(cookies.some(cookie => cookie.name === "hs_staff_token"));
  await admin.goto("http://localhost:3001/en/merchant", { waitUntil: "domcontentloaded", timeout: 90000 });
  await admin.getByRole("heading", { name: title, exact: true }).waitFor(); mark("Customer logout leaves the merchant portal authenticated");
  await admin.screenshot({ path: resolve(evidence, "merchant-authenticated.png"), fullPage: true });
  await admin.setViewportSize({ width: 390, height: 844 });
  const toggle = admin.locator('[aria-controls="admin-tools"]');
  await toggle.focus();
  await admin.keyboard.press("Enter");
  await admin.waitForSelector('#admin-tools .md-header-merchant:focus', { timeout: 5000 });
  await admin.keyboard.press("Tab");
  await admin.keyboard.press("Escape");
  await admin.waitForSelector('[aria-controls="admin-tools"][aria-expanded="false"]:focus', { timeout: 5000 });
  mark("Mobile account tools focus their first link and return focus on Escape");
  assert.deepEqual(errors, [], "Browser runtime exceptions occurred"); mark("No JavaScript page exceptions in connected journeys");
  await writeFile(resolve(evidence, "result.json"), JSON.stringify({ passed: true, checks, built, paymentAcceptance: false, environment: process.env.GITHUB_ACTIONS === "true" ? "GitHub CI, payments disabled" : "isolated local run, payments disabled" }, null, 2));
} catch (cause) {
  const error = cause instanceof Error ? cause : new Error("Browser check failed");
  await writeFile(resolve(evidence, "result.json"), JSON.stringify({ passed: false, error: error.message, errors, checks, paymentAcceptance: false }, null, 2)).catch(() => {});
  for (const [name, page] of [["admin", admin], ["store", store]] as const) await page?.screenshot({ path: resolve(evidence, `${name}-failed.png`), fullPage: true }).catch(() => {});
  console.error(error.message);
  console.error(logs.slice(-30).join("").replaceAll(password, "[redacted]").replaceAll(jwtSecret, "[redacted]"));
  process.exitCode = 1;
} finally {
  await browser?.close();
  for (const child of children) if (child.exitCode === null) child.kill("SIGTERM");
  for (const child of children) if (child.exitCode === null) await Promise.race([once(child, "exit"), sleep(5000).then(() => { if (child.exitCode === null) child.kill("SIGKILL"); })]);
  try {
    if (db && owned && mongoose.connection.readyState === 1) {
      await assertTestServer(db.admin(), process.env, "browser");
      if (await db.collection<{ _id: string }>("ci_lease").findOne({ _id: owner })) await db.dropDatabase();
    }
  } finally {
    await mongoose.disconnect();
    for (const path of imageFiles) await unlink(path).catch(() => {});
  }
}
