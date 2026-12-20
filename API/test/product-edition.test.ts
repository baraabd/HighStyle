import test from "node:test";
import assert from "node:assert/strict";
import { Types } from "mongoose";
import { cleanCopy, localizePage, orderedPhotos, validEdit, type PageEdit } from "../shared/productPage.js";
import { discountedMinor } from "../shared/catalogMoney.js";
import { publishProductPage } from "../Services/publishProductPage";
import operations = require("../GraphQL/Resolver/operationsResolver");
import Product = require("../Model/physicalProductModel");
import Permission = require("../Model/permissionModel");
import { disposableDatabase } from "./helpers/database";

const edit: PageEdit = {
  titleAr: "  سترة  ", titleEn: "", storyAr: "", storyEn: "  Linen  ",
  cover: 1, discount: 12.5, revision: 0,
};

test("a draft localizes each field independently without changing the catalog or photo input", () => {
  const product = { title: "Jacket", description: "Original", pageCopy: cleanCopy(edit) };
  assert.equal(localizePage(product, "ar").title, "سترة");
  assert.equal(localizePage(product, "ar").description, "Original");
  assert.equal(localizePage(product, "en").title, "Jacket");
  assert.equal(localizePage(product, "en").description, "Linen");
  assert.equal(localizePage(product, "sv"), product);
  assert.equal(product.title, "Jacket");
  const photos = Object.freeze(["front", "side", "back"]);
  assert.deepEqual(orderedPhotos(photos, 1), ["side", "front", "back"]);
  assert.deepEqual(orderedPhotos([], 0), []);
  assert.equal(discountedMinor(19.99, edit.discount), 1749);
});

test("edition limits cover missing photos, non-finite discounts, stale inputs and oversized copy", () => {
  assert.ok(validEdit(edit, 2));
  assert.ok(validEdit({ ...edit, cover: 0, discount: 0 }, 0));
  assert.ok(validEdit({ ...edit, discount: 100 }, 2));
  for (const change of [
    { revision: -1 }, { revision: 0.1 }, { cover: 2 }, { cover: -1 }, { cover: 0.4 },
    { discount: 100.01 }, { discount: -1 }, { discount: NaN }, { discount: Infinity },
    { titleAr: "س".repeat(161) }, { storyEn: "x".repeat(4001) },
  ]) assert.equal(validEdit({ ...edit, ...change }, 2), false);
});

test("publication requires edit permission before accessing the product", async () => {
  const id = String(new Types.ObjectId());
  const context = { userId: id, principalType: "staff", user: { _id: id, role: "User", company: id, permissions: [] } };
  await assert.rejects(operations.Mutation.publishProductPage(null, { id, input: edit }, context), { statusCode: 403 });
});

test("publishing is company-scoped, refuses concurrent revisions and preserves stock and list price", {
  skip: process.env.RUN_DB_TESTS !== "true", timeout: 30000,
}, async t => {
  t.after(await disposableDatabase());
  const company = new Types.ObjectId();
  const permission = await Permission.create({ module: "Products", name: "Edit Products" });
  const staff = String(new Types.ObjectId());
  const context = { userId: staff, principalType: "staff",
    user: { _id: staff, role: "User", company, permissions: [permission._id] } };
  const photos = ["/uploads/a.jpg", "/uploads/b.jpg"];
  const product = await Product.create({ title: "Jacket", company, SKU: "E-1", price: 19.99,
    stockQuantity: 7, reservedQuantity: 3, images: photos });
  const id = String(product._id);
  await assert.rejects(publishProductPage({ id, input: edit }, {
    ...context, user: { ...context.user, company: new Types.ObjectId() },
  }), { statusCode: 404 });
  await assert.rejects(publishProductPage({ id, input: { ...edit, cover: 7 } }, context), { statusCode: 400 });
  const write = () => operations.Mutation.publishProductPage(null, { id, input: edit }, context);
  const attempts = await Promise.allSettled([write(), write()]);
  assert.equal(attempts.filter(result => result.status === "fulfilled").length, 1);
  await assert.rejects(write(), { statusCode: 409 });
  const saved = await Product.findById(id).lean().orFail();
  assert.equal(saved.pageCopy?.titleAr, "سترة");
  assert.equal(saved.discount, 12.5);
  assert.equal(saved.price, 19.99);
  assert.equal(saved.stockQuantity, 7);
  assert.equal(saved.reservedQuantity, 3);
  assert.deepEqual(saved.images, [photos[1], photos[0]]);
});
