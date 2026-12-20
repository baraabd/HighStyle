import { pathToFileURL } from 'node:url';
import type { Page, BrowserType } from 'playwright-core';
import { ensure, poll, parseGraphql, type Clients, type Customer, type Product, type ClientConfig } from './hosted-clients.ts';

type Engines = Pick<typeof import("playwright-core"),"chromium"|"firefox"|"webkit">;
export async function browserModule(modulePath: string): Promise<Engines> {
  try { return await import(modulePath.startsWith('file:') ? modulePath : pathToFileURL(modulePath).href); }
  catch { throw new Error('Playwright module is unavailable; install the pinned package and all three browser engines'); }
}

async function contextFor(engine: BrowserType, config: ClientConfig, { mobile = false, javascriptEnabled = true } = {}) {
  const chromiumPath = engine.name() === 'chromium' ? process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE : undefined;
  const browser = await engine.launch({ headless: true, ...(chromiumPath ? { executablePath: chromiumPath } : {}) });
  const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1365, height: 900 }, locale: 'en-US', javaScriptEnabled: javascriptEnabled, ...(mobile ? { isMobile: true, hasTouch: true } : {}) });
  const bypass = config.vercelBypass;
  if (bypass) {
    await context.route(`${config.storefrontOrigin}/**`, async route => {
      // Scope the bypass to this one staging origin; never send it to Stripe.
      await route.continue({ headers: { ...route.request().headers(), 'x-vercel-protection-bypass': bypass } });
    });
  }
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  const failures: string[] = [];
  page.on('pageerror', () => { if (page.url().startsWith(`${config.storefrontOrigin}/`)) failures.push('uncaught-page-error'); });
  page.on('response', response => { if ([config.storefrontOrigin, config.apiOrigin].includes(new URL(response.url()).origin) && response.status() >= 500) failures.push('application-server-error'); });
  return { browser, context, page, failures };
}

export async function authBeforeHydration(playwright: Engines, config: ClientConfig) {
  const { browser, page, failures } = await contextFor(playwright.chromium, config, { javascriptEnabled: false });
  try {
    for (const route of ['login', 'register']) {
      await page.goto(`${config.storefrontOrigin}/en/page/account/${route}`, { waitUntil: 'domcontentloaded' });
      const form = page.getByTestId(`${route}-form`);
      await form.waitFor({ state: 'visible' });
      ensure((await form.getAttribute('method'))?.toLowerCase() === 'post', `${route} form can expose credentials through a native GET submission`);
      ensure(await form.getAttribute('data-ready') === 'false', `${route} form claims readiness before JavaScript hydration`);
      const controls = await form.locator('input:not([type="hidden"]), button[type="submit"]').all();
      ensure(controls.length >= 3, `${route} credential form controls are incomplete`);
      for (const control of controls) ensure(await control.isDisabled(), `${route} form accepts credentials before its submit handler is ready`);
    }
    ensure(failures.length === 0, 'Pre-hydration authentication pages observed a server failure');
    return { javascriptEnabled: false, login: 'passed', register: 'passed', nativeMethod: 'post', controlsDisabled: true };
  } finally { await browser.close(); }
}

async function shopJourney(page: Page, config: ClientConfig, customer: Customer, product: Product) {
  const productPath = `/en/product-details/${product._id}`;
  await page.goto(`${config.storefrontOrigin}/en/page/account/login?returnTo=${encodeURIComponent(productPath)}`, { waitUntil: 'domcontentloaded' });
  // Exercise the form only after the application exposes its hydrated state,
  // including the intended return path and enabled credential controls.
  await page.locator('[data-testid="login-form"][data-ready="true"]').waitFor({ state: 'visible' });
  const loginForm = page.getByTestId('login-form');
  await loginForm.locator('input[type="email"]').fill(customer.email);
  await loginForm.locator('input[type="password"]').fill(customer.password);
  await loginForm.locator('button[type="submit"]').click();
  await page.waitForURL(url => url.origin === config.storefrontOrigin && url.pathname === productPath);
  await page.getByTestId('add-to-cart').waitFor({ state: 'visible' });
  for (const options of await page.locator('fieldset.hs-options').all()) await options.locator('button').first().click();
  await page.getByTestId('add-to-cart').click();
  await poll(async () => page.locator('.hs-count').first().textContent().catch(() => ''), value => Number(value) >= 1, 'cart updated after adding product', { timeout: 20_000 });
  await page.getByTestId('mini-cart-trigger').click();
  await page.getByRole('dialog').getByTestId('view-cart').click();
  await page.waitForURL(url => url.pathname === '/en/page/account/cart');
  await page.getByTestId('checkout-submit').waitFor({ state: 'visible' });
  ensure((await page.locator('body').innerText()).includes(product.title), 'The added product was not shown in the browser cart');
  await page.getByRole('button', { name: new RegExp(`^Increase quantity:`) }).first().click();
  await poll(() => page.locator('.hs-cart-item output').first().textContent(), value => value === '2', 'cart quantity increase', { timeout: 20_000 });
  await page.getByRole('button', { name: new RegExp(`^Decrease quantity:`) }).first().click();
  await poll(() => page.locator('.hs-cart-item output').first().textContent(), value => value === '1', 'cart quantity decrease', { timeout: 20_000 });
  for (const [field, value] of Object.entries({ street: '1 Test Street', city: 'Gothenburg', state: 'Vastra Gotaland', postalCode: '41101', country: 'Sweden' })) {
    const input = page.locator(`[name="${field}"]`);
    if (await input.evaluate(element => element.tagName === 'SELECT')) await input.selectOption({ label: value });
    else await input.fill(value);
  }
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByTestId('cart-checkout').waitFor({ state: 'visible' });
  ensure((await page.locator('body').innerText()).includes(product.title), 'Customer session or cart did not survive a page reload');
  ensure(await page.locator('[name="street"]').inputValue() === '1 Test Street', 'Delivery address was lost after a page reload');
}

async function fillStripe(page: Page, selectors: string, value: string, { required = true } = {}) {
  for (let attempt = 0; attempt < (required ? 20 : 1); attempt++) {
    for (const frame of page.frames()) {
      const locator = frame.locator(selectors).first();
      if (await locator.isVisible().catch(() => false)) { await locator.fill(value); return; }
    }
    await page.waitForTimeout(300);
  }
  ensure(!required, 'Stripe test Checkout field was unavailable; review the hosted test flow manually');
}

export async function payInBrowser(playwright: Engines, config: ClientConfig, customer: Customer, product: Product, clients: Clients) {
  const { browser, page, failures } = await contextFor(playwright.chromium, config);
  try {
    await shopJourney(page, config, customer, product);
    ensure(await page.getByTestId('checkout-submit').isEnabled(), 'Hosted checkout is disabled or its delivery form is incomplete');
    const responsePromise = page.waitForResponse(response => /\bstartCartCheckout\b/.test(response.request().postData() || '') && response.request().method() === 'POST');
    await page.getByTestId('checkout-submit').click();
    const result = parseGraphql(await (await responsePromise).json());
    ensure(!result.errors && result.data?.startCartCheckout?.order, 'Browser checkout did not create an order');
    const checkout = result.data.startCartCheckout;
    const url = new URL(checkout.paymentIntentClientSecret);
    ensure(url.protocol === 'https:' && url.hostname === 'checkout.stripe.com', 'Browser did not receive an official Stripe hosted Checkout URL');
    await page.waitForURL(current => current.origin === 'https://checkout.stripe.com', { timeout: 45_000 });
    const session = await clients.stripe(`/v1/checkout/sessions?limit=100`);
    const own = session.data?.find(item => item.metadata?.orderId === checkout.order);
    ensure(own?.livemode === false && own.id.startsWith('cs_test_') && own.metadata?.customerId === customer.id, 'Stripe session is not the intended test customer and order');
    // This is Stripe's documented test card, never a real card or live-mode payment.
    await fillStripe(page, 'input[name="cardNumber"], #cardNumber, input[autocomplete="cc-number"]', '4242424242424242');
    await fillStripe(page, 'input[name="cardExpiry"], #cardExpiry, input[autocomplete="cc-exp"]', `12${String(new Date().getUTCFullYear() + 3).slice(-2)}`);
    await fillStripe(page, 'input[name="cardCvc"], #cardCvc, input[autocomplete="cc-csc"]', '123');
    await fillStripe(page, 'input[name="billingName"], #billingName, input[autocomplete="cc-name"]', 'HighStyle Acceptance', { required: false });
    await fillStripe(page, 'input[name="billingPostalCode"], #billingPostalCode, input[autocomplete="postal-code"]', '41101', { required: false });
    await page.getByRole('button', { name: /^(?:Pay|Betala|Payer|ادفع)(?:\s|$)/i }).click();
    await page.waitForURL(current => current.origin === config.storefrontOrigin && current.pathname.includes('/order-success') && current.searchParams.get('order_id') === checkout.order, { timeout: 90_000 });
    await poll(async () => page.getByTestId('order-status').getAttribute('data-payment-status').catch(() => ''), status => status === 'PAID', 'browser confirmation of the exact paid order');
    ensure(failures.length === 0, 'Chromium observed an application exception or server failure');
    return { orderId: checkout.order, sessionId: own.id, browserVersion: browser.version() };
  } finally { await browser.close(); }
}

const fitsViewport = () => document.documentElement.scrollWidth <= window.innerWidth + 1;

export async function browserSmoke(playwright: Engines, engineName: keyof Engines, config: ClientConfig, customer: Customer, product: Product, options: {mobile?:boolean} = {}) {
  const mobile = options.mobile ?? engineName === 'webkit';
  const { browser, page, failures } = await contextFor(playwright[engineName], config, { mobile });
  try {
    await shopJourney(page, config, customer, product);
    await page.keyboard.press('Tab');
    ensure(await page.evaluate(() => document.activeElement && document.activeElement !== document.body), `${engineName} keyboard focus did not reach an interactive control`);
    if (mobile) ensure(await page.evaluate(fitsViewport), 'Mobile cart has horizontal overflow');
    await page.getByRole('link', { name: 'HighStyle home', exact: true }).click();
    await page.getByTestId('product-card').first().waitFor({ state: 'visible' });
    await page.locator('#store-language').selectOption('ar');
    await page.waitForURL(url => url.pathname === '/ar');
    await page.locator('#collection').waitFor();
    await page.getByTestId('product-card').first().waitFor({ state: 'visible' });
    await poll(() => page.evaluate(() => getComputedStyle(document.querySelector('#collection') ?? document.body).direction === 'rtl'), Boolean, 'hydrated Arabic catalog RTL layout', { timeout: 20_000 });
    if (mobile) ensure(await page.evaluate(fitsViewport), 'Mobile Arabic catalog has horizontal overflow');
    ensure(failures.length === 0, `${engineName} observed an application exception or server failure`);
    return { engine: engineName, version: browser.version(), viewport: mobile ? '390x844' : '1365x900', rtl: 'passed', checks: ['login', 'product-options', 'add-to-cart', 'quantity-change', 'delivery-address', 'session-and-cart-reload', 'keyboard-focus', 'rtl-layout', ...(mobile ? ['mobile-overflow'] : [])] };
  } finally { await browser.close(); }
}
