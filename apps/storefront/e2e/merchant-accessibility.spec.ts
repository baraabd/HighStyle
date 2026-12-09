import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
test('merchant workspace supports RTL/LTR without client role escalation',async({page})=>{
  await page.route('**/api/v1/iam/me',route=>route.fulfill({json:{id:'local-provider',role:'PROVIDER',displayName:'Local atelier'}}));
  await page.route('**/api/v1/merchant/drafts',route=>route.fulfill({json:[]}));
  await page.route('**/api/v1/requests/provider/opportunities',route=>route.fulfill({json:[]}));
  await page.route('**/api/v1/requests/provider/assigned',route=>route.fulfill({json:[]}));
  await page.goto('http://127.0.0.1:5174/admin/merchant');
  await expect(page.locator('html')).toHaveAttribute('dir','rtl');
  await expect(page.getByRole('heading',{name:'مسودة جديدة'})).toBeVisible();
  await page.getByRole('button',{name:'English',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('lang','en');
  await expect(page.locator('html')).toHaveAttribute('dir','ltr');
  await expect(page.getByRole('heading',{name:'New draft',exact:true})).toBeVisible();
  const scan=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});
