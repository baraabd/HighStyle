/** Called only in the connected-browser runner's owned, disposable database. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { Page } from "playwright-core";

export async function accountJourney(page: Page, orderId: string) {
  const panel = page.locator(".ac-panel");
  const section = (name: string) => page.locator(".ac-sections").getByRole("link", { name, exact: true }).click();
  await page.goto("http://localhost:3000/ar/page/account/orders?section=wallet&order=" + orderId, { waitUntil: "domcontentloaded" });
  await panel.getByText("فاتورة ضريبية", { exact: true }).waitFor();
  await panel.getByText(/الضمان سارٍ/).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2));
  const [file] = await Promise.all([page.waitForEvent("download"), panel.getByRole("button", { name: /تنزيل كتيّب/ }).click()]);
  assert.equal((await readFile(await file.path(), "utf8")).trim(), "Care instructions");
  await file.delete();
  await section("الطلبات المتكرّرة");
  await panel.getByRole("button", { name: "اطلب مجددًا", exact: true }).click();
  await panel.getByRole("link", { name: "عرض حقيبتك" }).waitFor();
  await panel.getByRole("button", { name: "اشترك", exact: true }).click();
  const next = panel.getByText(/الإضافة التالية/);
  const original = await next.innerText();
  await panel.getByRole("button", { name: "تخطّي الشحنة" }).click();
  await page.waitForFunction(value => !document.querySelector(".ac-panel")?.textContent?.includes(value), original);
  const skipped = await next.innerText();
  assert.notEqual(skipped, original);
  await panel.getByRole("button", { name: "تأجيل ٧ أيام" }).click();
  await page.waitForFunction(value => !document.querySelector(".ac-panel")?.textContent?.includes(value), skipped);
  assert.notEqual(await next.innerText(), skipped);
  await section("الاستبدال");
  await panel.locator("select").first().selectOption("L");
  for (const name of ["unused", "tags", "packaging"]) await panel.locator('input[name="' + name + '"]').check();
  await panel.getByRole("button", { name: "تسجيل الإرجاع وطلب البديل" }).click();
  const replacement = panel.getByRole("link", { name: /تتبّع البديل/ });
  const href = await replacement.getAttribute("href");
  assert.ok(href);
  const id = new URL(href, page.url()).searchParams.get("order");
  assert.ok(id && id !== orderId);
  const windows = [2, 4].map(days => {
    const start = Date.now() + days * 86_400_000;
    return { start: new Date(start).toISOString(), end: new Date(start + 3_600_000).toISOString() };
  });
  const response = await page.context().request.post("http://localhost:3001/api/graphql", {
    headers: { "X-HighStyle-Client": "admin" }, data: {
      query: "mutation Publish($id: ID!, $windows: [DeliveryWindowInput!]!) { setDeliveryWindows(orderId: $id, revision: 0, windows: $windows) { revision } }",
      variables: { id, windows },
    },
  });
  assert.equal(response.status(), 200);
  assert.deepEqual(await response.json(), { data: { setDeliveryWindows: { revision: 1 } } });
  await replacement.click();
  await panel.getByText("إعادة جدولة التسليم").click();
  await panel.getByRole("radio").check();
  await panel.getByRole("button", { name: "تأكيد الموعد" }).click();
  await panel.getByText("تم تأكيد الموعد الجديد.").waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2));
  return id;
}
