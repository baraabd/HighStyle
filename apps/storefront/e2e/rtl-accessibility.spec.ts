import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
const products=[{id:'p1',slug:'test-suit',titleAr:'بدلة تجريبية',subtitleAr:'قصّة أنيقة',descriptionAr:'وصف اختبار',brand:'MAISON DAMAS',category:'SUITS',gender:'MEN',fulfillment:'READY_TO_SHIP',fabric:'صوف',careNotes:'تنظيف جاف',priceUsd:'200',depositPercent:0,leadDaysMin:2,leadDaysMax:5,heroImageUrl:'https://images.unsplash.com/photo-1598032895397-b9472444bf93?w=400',inStock:true}];
test.beforeEach(async({page})=>{
  await page.route('**/api/v1/iam/me',route=>route.fulfill({status:401,contentType:'application/json',body:JSON.stringify({message:'unauthorized'})}));
  await page.route('**/api/v1/iam/refresh',route=>route.fulfill({status:401,contentType:'application/json',body:'{}'}));
  await page.route('**/api/v1/products*',route=>{
    const u=new URL(route.request().url());
    if(u.pathname.endsWith('/suggestions')) return route.fulfill({json:{brands:[],products:[]}});
    const item=products.filter(p=>!u.searchParams.get('gender')||u.searchParams.get('gender')===p.gender).filter(p=>!u.searchParams.get('fulfillment')||u.searchParams.get('fulfillment')===p.fulfillment);
    return route.fulfill({json:{items:item,total:item.length,page:1,pages:1}});
  });
});
test('enforces Arabic RTL, updates live filters, and has no targeted WCAG axe violations',async({page})=>{
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang','ar');
  await expect(page.locator('html')).toHaveAttribute('dir','rtl');
  await expect(page.getByRole('heading',{name:'مختارات الدار'})).toBeVisible();
  await expect(page.getByRole('button',{name:/تفاصيل بدلة تجريبية/})).toBeVisible();
  await page.getByRole('button',{name:'توريد عالمي',exact:true}).click();
  await expect(page.getByText('0 قطعة في هذه المجموعة')).toBeVisible();
  await page.getByRole('button',{name:'جميع القطع'}).click();
  await expect(page.getByText('1 قطعة في هذه المجموعة')).toBeVisible();
  const scan=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});
test('opens keyboard-accessible sign-in dialog',async({page})=>{
  await page.goto('/');
  await page.getByRole('button',{name:'تسجيل الدخول'}).click();
  const dialog=page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading',{name:'دخول حصري إلى دارك'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
});
