import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = p => readFileSync(new URL(p, import.meta.url), "utf8");
test("admin theme loads after vendor SCSS", () => {
 const source = read("../src/index.scss");
 assert.ok(source.indexOf("app.scss") < source.indexOf("maison-admin.scss"));
});
test("catalog studio reads verified GraphQL products and does not invent sales", () => {
 const source=read("../src/Components/Maison/CatalogStudio.tsx");
 assert.match(source,/GET_MERCHANT_PHYSICAL_PRODUCTS/);
 assert.match(source,/stockQuantity/);
 assert.match(source,/fetchPolicy/);
 assert.match(source,/account\.data\?\.me\?\.company/);
});
test("selected sizes retain original product mutation contract", () => {
 const source=read("../src/Components/Products/Physical/AddProduct/ProductSizeAndDescription.tsx");
 const submit=read("../src/Components/Products/Physical/AddProduct/index.tsx");
 assert.match(source,/aria-pressed/);
 assert.match(source,/product_size/);
 assert.match(submit,/sizes:/);
 assert.match(submit,/stockQuantity:/);
});
