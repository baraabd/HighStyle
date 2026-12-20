import { accountJourney } from "./acceptance/account-journey.ts";
import { assertTestServer, demoCiTarget } from "../API/shared/demo-ci-target.ts";
import { waitForLoginHydration } from "./browser-login.ts";
import { assertArabicViewport, checkCartAndSave, editConnectedProduct, restoreInMobileCart } from "./acceptance/cart-browser.ts";
import { checkDiscovery, discoveryFixtures, setSearchAttributes } from "./acceptance/discovery-browser.ts";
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
const cartLine = z.object({
  ProductID: identity.shape.id, quantity: z.number().int().positive(), title: z.string(),
  color: z.string(), size: z.string(), price: z.number(),
});
const proxyResponse = z.object({
  currentCustomer: identity.extend({ isGuest: z.boolean() }).optional(), me: identity.optional(), logout: z.literal(true).optional(),
  getCart: z.object({
    totalAmount: z.number(), products: z.array(cartLine),
    savedProducts: z.array(cartLine.extend({ currentPrice: z.number().nullable() })),
  }).optional(),
});
const uri = demoCiTarget(process.env, "browser");
if (!uri) throw Error("Connected browser acceptance requires the isolated test runner or GitHub CI profile");
const evidence = resolve(process.env.RUNNER_TEMP || "test-results", "highstyle-connected-browser");
const children: import("node:child_process").ChildProcess[] = [], errors: string[] = [], logs: string[] = [], checks: string[] = [];
const owner = randomUUID(), password = randomBytes(30).toString("base64url");
const jwtSecret = randomBytes(48).toString("hex");
const email = `admin-${owner}@example.invalid`, customerEmail = `customer-${owner}@example.invalid`;
let db, owned = false, browser, admin, store, imageFile;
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
  for (const Model of Object.values(mongoose.models)) { await Model.createCollection(); await Model.createIndexes(); }
  const company = await Company.create({ name: `Browser ${owner}` });
  const { PERMISSION_MATRIX }: {PERMISSION_MATRIX:Record<string,string[]>} = require("./dist/scripts/bootstrap-local-admin");
  const permissions = await Permission.insertMany(Object.entries(PERMISSION_MATRIX).flatMap(([module, names]) => names.map(name => ({ module, name }))));
  const staff = await User.create({ email, firstname: "Browser", lastname: "Admin", role: "Admin", company: company._id, permissions: permissions.map(permission => permission._id), password: await bcrypt.hash(password, 10) });
  env.PLATFORM_ADMIN_IDS = String(staff._id);
  const category = await Category.create({ name: "Browser collection", type: "Physical", description: "CI collection", company: company._id });
  const sub = await Subcategory.create({ name: "Browser category", type: "Physical", description: "CI subcategory", category_id: category._id, company: company._id });
  const filename = `ci-browser-${owner}.jpg`; imageFile = resolve(root, "API/uploads", filename);
  await mkdir(dirname(imageFile), { recursive: true }); await copyFile(resolve(root, "frontend/public/assets/images/pro3/1.jpg"), imageFile);
  const catalogFields = {
    description: "Real browser integration fixture", stockQuantity: 12, status: "Available" as const,
    category: category._id, subcategory: sub._id, company: company._id, tags: ["browser"],
    metaTitle: "Browser product", metaDescription: "Browser integration product", images: ["/uploads/" + filename],
  };
  const product = await Product.create({
    ...catalogFields, title: "Connected browser product", SKU: "BROWSER-001", price: 25, discount: 20,
    colors: ["Navy"], sizes: ["M"],
  });
  const accessory = await Product.create({ ...catalogFields, title: "Silk scarf", SKU: "BROWSER-002", price: 80 });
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
  const expectedPhoto = await readFile(imageFile);
  for (const origin of ["http://localhost:3000", "http://localhost:3001"]) {
    const response = await context.request.get(origin + "/uploads/" + filename, { maxRedirects: 0 });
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
  const title = "Connected browser product edited";
  await editConnectedProduct(admin, String(product._id), product.title, "name", title, setSearchAttributes);
  const edited = await Product.findById(product._id).orFail();
  assert.equal(edited.title, title);
  assert.equal(edited.discount, 20);
  assert.equal(edited.stockQuantity, 12);
  assert.equal(edited.deliveryDays, 0);
  assert.equal(edited.rainproof, false);
  mark("Product editor preserves price and inventory and distinguishes unknown attributes from 0 and false");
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
  const currentCustomer = async () => (await query(context, "http://localhost:3000", "storefront", "{currentCustomer{id isGuest}}")).currentCustomer;
  const customer = await currentCustomer();
  assert.ok(customer && !customer.isGuest);
  assert.equal((await query(context, "http://localhost:3001", "admin", "{me{id}}")).me?.id, String(staff._id));
  mark("Customer registration/login through storefront proxy preserves simultaneous staff session");
  const buyFixture = async (page: Page) => {
    await page.goto(`http://localhost:3000/en/product-details/${product._id}`, { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.getByRole("heading", { name: title, exact: true }).waitFor();
    await page.getByRole("button", { name: "Navy", exact: true }).click();
    await page.getByRole("button", { name: "M", exact: true }).click();
    await page.getByTestId("buy-now").click();
    await page.waitForURL(/\/page\/account\/cart/, { timeout: 30000 });
  };
  await buyFixture(store);
  await store.getByText(title, { exact: true }).first().waitFor();
  const readCart = async (id = customer.id) => (await query(context, "http://localhost:3000", "storefront", `
    query BrowserCart($id: ID!) {
      getCart(userId: $id) {
        totalAmount
        products { ProductID quantity title color size price }
        savedProducts { ProductID quantity title color size price currentPrice }
      }
    }`, { id })).getCart;
  const variant = { ProductID: String(product._id), quantity: 1, title, size: "M", color: "Navy", price: 20 };
  assert.deepEqual(await readCart(), { totalAmount: 20, products: [variant], savedProducts: [] });
  mark("Edited product is visible to the customer and real cart uses server-discounted price");
  await store.evaluate(() => localStorage.removeItem("customerDetail")); await store.reload({ waitUntil: "domcontentloaded" });
  await store.getByText(title, { exact: true }).first().waitFor(); mark("Customer session recovers from server after local display storage is cleared");
  await checkCartAndSave(store, accessory.title, evidence);
  assert.deepEqual(await readCart(), { totalAmount: 0, products: [], savedProducts: [{ ...variant, currentPrice: 20 }] });
  mark("Delivery estimates survive reload, one suggestion unlocks free shipping, and saving the last variant preserves its options");
  await editConnectedProduct(admin, String(product._id), title, "price", "20");
  assert.equal((await Product.findById(product._id).orFail()).price, 20);
  assert.deepEqual(await readCart(), { totalAmount: 0, products: [], savedProducts: [{ ...variant, currentPrice: 16 }] });
  mark("A real merchant price cut updates the watched unit price while retaining the original price");
  await store.setViewportSize({ width: 390, height: 844 });
  await store.goto("http://localhost:3000/ar", { waitUntil: "domcontentloaded", timeout: 90000 });
  await store.getByTestId("product-card").first().waitFor();
  await store.getByTestId("product-card").first().locator("img").scrollIntoViewIfNeeded();
  await store.waitForFunction(expected => {
    const image = document.querySelector('[data-testid="product-card"] img');
    return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 100 && new URL(image.currentSrc).pathname === expected;
  }, "/uploads/" + filename);
  mark("Mobile product image actually decodes from the uploaded file, not the fallback placeholder");
  await assertArabicViewport(store);
  mark("Arabic mobile storefront renders right-to-left without horizontal overflow");
  await store.screenshot({ path: resolve(evidence, "storefront-mobile-ar.png"), fullPage: true });
  await restoreInMobileCart(store, evidence);
  const repricedCart = { totalAmount: 16, products: [{ ...variant, price: 16 }], savedProducts: [] };
  assert.deepEqual(await readCart(), repricedCart);
  mark("Arabic mobile mini-cart reports the drop, returns focus on Escape and restores the same variant at its live price");
  const Order: typeof import("../API/Model/orderModel.js") = require("./dist/Model/orderModel");
  await Product.updateOne({ _id: product._id }, { $addToSet: { sizes: "L" } });
  const consumable = await Product.create({
    ...catalogFields, title: "Refill", SKU: "BROWSER-003", price: 10, stockQuantity: 8, tags: ["consumable"],
  });
  // This historical order retains the purchase price before the merchant's price cut.
  const delivered = await Order.create({
    customer: customer.id, orderStatus: "DELIVERED", paymentStatus: "PAID", deliveredAt: new Date(),
    inventoryStatus: "COMMITTED", inventoryCommittedAt: new Date(), paymentIntentId: "pi_test_" + owner,
    amountMinor: 3300, finalTotal: 33, taxMinor: 300, currency: "usd",
    invoiceIssuer: { name: "Test supplier", address: "Test address", taxId: "TEST-001" },
    shippingAddress: { street: "Test road", city: "City", postalCode: "12345", state: "State", country: "US" },
    products: [
      { productType: "PHYSICAL", productId: product._id, title, size: "M", color: "Navy", quantity: 1,
        unitAmountMinor: 2000, totalAmountMinor: 2000, warrantyMonths: 12, hasManual: true, manualText: "Care instructions" },
      { productType: "PHYSICAL", productId: consumable._id, title: consumable.title, quantity: 1,
        unitAmountMinor: 1000, totalAmountMinor: 1000 },
    ],
  });
  const replacementId = await accountJourney(store, String(delivered._id), evidence);
  assert.deepEqual(await readCart(), {
    totalAmount: 26, savedProducts: [],
    products: [
      { ...variant, price: 16 },
      { ProductID: String(consumable._id), quantity: 1, title: consumable.title, size: "", color: "", price: 10 },
    ],
  }, "Reordering must keep the restored variant and use current catalog prices");
  const replacement = await Order.findById(replacementId).orFail();
  assert.equal(String(replacement.exchange?.originalOrder), String(delivered._id));
  assert.equal(replacement.products[0].size, "L");
  assert.equal(replacement.exchange?.status, "REQUESTED");
  mark("Arabic mobile wallet and manual, reorder, subscribe, skip, defer, instant replacement and rescheduling");
  await store.setViewportSize({ width: 390, height: 844 });
  await Product.insertMany(discoveryFixtures.map(item => ({
    ...item, category: category._id, subcategory: sub._id, company: company._id, images: ["/uploads/" + filename],
  })));
  await checkDiscovery(store, evidence, mark);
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
  // The customer cookie was cleared above. A fresh product view must be
  // purchasable without registration, with its own server-scoped bag.
  await buyFixture(store);
  await store.getByTestId("cart-checkout").locator('[name="email"]').waitFor();
  const guest = await currentCustomer();
  assert.ok(guest?.isGuest && guest.id !== customer.id);
  assert.deepEqual(await readCart(guest.id), repricedCart);
  await store.goto("http://localhost:3000/ar/page/account/cart", { waitUntil: "domcontentloaded", timeout: 90000 });
  const checkout = store.getByTestId("cart-checkout");
  await checkout.locator('[name="recipientFirst"]').fill("ريم");
  await checkout.locator('[name="recipientLast"]').fill("سالم");
  await checkout.locator('[name="email"]').fill("guest@example.invalid");
  await checkout.locator('[name="country"]').fill("SE");
  const postal = checkout.locator('[name="postalCode"]');
  await postal.fill("41O01");
  assert.equal(await postal.evaluate(input => (input as HTMLInputElement).checkValidity()), false);
  await checkout.getByRole("button", { name: /41001/ }).click();
  assert.equal(await postal.inputValue(), "41001");
  const unit = checkout.locator('[name="unit"]');
  await unit.fill("شقة ٠٤");
  await unit.blur();
  await store.waitForFunction(() => document.querySelector<HTMLInputElement>('[name="unit"]')?.value === "04");
  assert.equal(await store.getByTestId("checkout-submit").isDisabled(), true);
  await assertArabicViewport(store);
  await store.screenshot({ path: resolve(evidence, "checkout-guest-mobile-ar.png"), fullPage: true });
  mark("Guest bag and Arabic checkout validate the postal correction and apartment on mobile");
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
    if (imageFile) await unlink(imageFile).catch(() => {});
  }
}
