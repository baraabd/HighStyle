import test from "node:test";
import { availableUnits, merchantAccess } from "../src/utils/merchantCatalog.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
test("admin theme loads after vendor SCSS", () => {
 const source = read("../src/index.scss");
 assert.ok(source.indexOf("app.scss") < source.indexOf("maison-admin.scss"));
});
test("catalog studio reads verified GraphQL products and does not invent sales", () => {
 const source=read("../src/Components/Maison/CatalogStudio.tsx");
 assert.match(source,/GET_MERCHANT_PHYSICAL_PRODUCTS/);
 assert.match(read("../src/GraphQL/Queries/maisonMerchantQueries.ts"), /stockQuantity availableQuantity/);
 assert.match(source,/fetchPolicy/);
 assert.match(source,/merchantAccess\(account\.error \? null : account\.data\?\.me\)/);
});
test("selected sizes retain original product mutation contract", () => {
 const source=read("../src/Components/Products/Physical/AddProduct/ProductSizeAndDescription.tsx");
 const submit=read("../src/Components/Products/Physical/AddProduct/index.tsx");
 assert.match(source,/aria-pressed/);
 assert.match(source,/product_size/);
 assert.match(submit,/sizes:/);
 assert.match(submit,/stockQuantity:/);
});

test("admin login uses the complete HighStyle Maison panel without Multikart placeholders", () => {
 const layout=read("../src/Layout/Login/index.tsx");
 const brand=read("../src/Layout/Login/LoginSlider.tsx");
 const form=read("../src/Layout/Login/LoginTabs/LoginForm.tsx");
 const tabs=read("../src/Layout/Login/LoginTabs/index.tsx");
 const theme=read("../src/maison-admin.scss");
 assert.match(layout,/md-auth-2027/);
 assert.match(brand,/HIGHSTYLE|HighStyle/);
 assert.doesNotMatch(brand,/Multikart|Lorem Ipsum|stats\.png|react-slick/i);
 assert.match(tabs,/highstyle-login-title/);
 assert.match(form,/LOGIN_USER/);
 assert.match(form,/exampleInputEmail1/);
 assert.match(form,/exampleInputPassword1/);
 assert.match(form,/md-auth-password-toggle/);
 assert.doesNotMatch(form,/SocialMediaIcons|Or log in with social platforms/);
 assert.match(theme,/\.md-auth-2027 \.md-auth-brand\{[^}]*background:#0E0E0E/);
});

test("admin production build does not download Google Fonts", () => {
 const layout=read("../src/app/layout.tsx");
 assert.doesNotMatch(layout,/from\s+["']next\/font\/google["']/);
 assert.doesNotMatch(layout,/Inter\(\s*\{/);
});

test("browser font loading preserves Inter, Maison typography and an offline fallback", () => {
 const layout=read("../src/app/layout.tsx");
 assert.match(layout,/family=Inter:wght@100\.\.900/);
 assert.match(layout,/fontFamily:\s*"'Inter', Arial, sans-serif"/);
 for (const family of ["Cairo", "Tajawal", "Cormorant+Garamond", "DM+Sans"]) {
  assert.ok(layout.includes(`family=${family}:`));
 }
 assert.match(layout,/display=swap/);
});

test("merchant catalog requires staff identity, company and a matching product permission", () => {
  const permission = { id: "p", module: "Products", name: "Edit Products" };
  const editor = { id: "staff", company: "company", permissions: [permission] };
  assert.deepEqual(merchantAccess(editor), { canAdd: false, canEdit: true, canView: true });
  for (const change of [{ id: "" }, { company: null }, { permissions: null }, { permissions: [{ ...permission, module: "Sales" }] }]) {
    assert.deepEqual(merchantAccess({ ...editor, ...change }), { canAdd: false, canEdit: false, canView: false });
  }
  for (const name of ["Add Products", "Delete Products"]) {
    assert.deepEqual(merchantAccess({ ...editor, permissions: [{ ...permission, name }] }),
      { canAdd: name === "Add Products", canEdit: false, canView: true });
  }
});

test("stock shown for sale excludes reservations and unavailable listings", () => {
  const product = { status: "Available", stockQuantity: 3, availableQuantity: 2 };
  assert.equal(availableUnits(product), 2);
  assert.equal(availableUnits({ ...product, status: "Unavailable" }), 0);
  assert.equal(availableUnits({ ...product, availableQuantity: -2 }), 0);
  assert.equal(availableUnits({ ...product, availableQuantity: 9 }), 3);
});
