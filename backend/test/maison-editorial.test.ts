import test from "node:test";
import { availableUnits, merchantAccess } from "../src/utils/merchantCatalog.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
test("admin theme loads after vendor SCSS", () => {
 const source = read("../src/index.scss");
 assert.match(source, /app\.scss[\s\S]*maison-admin\.scss/);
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
 assert.match(theme,/\.md-auth-brand\s*\{[^}]*background:\s*var\(--maison-deep\)/);
});

test("admin uses shared, locally served fonts without external or inline overrides", () => {
  const layout = read("../src/app/layout.tsx");
  const shared = read("../../shared/maison.css");
  assert.match(layout, /index\.scss[\s\S]*shared\/maison\.css/);
  assert.doesNotMatch(layout, /next\/font\/google|fonts\.(?:googleapis|gstatic)\.com|fontFamily/);
  assert.match(shared, /--maison-sans:\s*[^;]*var\(--maison-arabic\)/);
  assert.match(shared, /--maison-arabic:[^;]*sans-serif/);
  const theme = read("../src/maison-admin.scss");
  assert.match(theme, /body\s*\{[^}]*font-family:\s*var\(--maison-sans\)/);
  assert.match(theme, /\[dir="rtl"\][^}]*letter-spacing:\s*normal/);
  assert.match(theme, /:focus-visible\s*\{[^}]*outline:\s*3px solid/);
});

test("Sass colors used to compute vendor button states agree with shared brand and status colors", () => {
  const variables = read("../public/assets/scss/theme/_variables.scss");
  const shared = read("../../shared/maison.css");
  const roles = {
    "theme-deafult": "wine",
    "secondary-color": "muted",
    "success-color": "success",
    "danger-color": "error",
    "warning-color": "bronze",
  };
  for (const [variable, role] of Object.entries(roles)) {
    const color = shared.match(new RegExp(`--maison-${role}:\\s*(#[a-f0-9]{6})`, "i"))?.[1];
    assert.ok(color, `Missing shared color for ${role}`);
    assert.match(variables, new RegExp(`\\$${variable}\\s*:\\s*${color}\\s*;`, "i"));
  }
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
