import test from "node:test";
import assert from "node:assert/strict";
import { digitalproductSchema, splitValues, validationErrors } from "../src/utils/validation.ts";

const product = {
  title: "Design book", SKU: "BOOK_1", category: "books", subcategory: "design",
  description: "Editorial design guide", price: "14.95", discount: "0", compatibility: "iOS, Android",
  fileFormat: "PDF", fileSize: "2.5 MB", tags: "design, editorial", version: "1.0", status: "Available",
  metaTitle: "Design book", metaDescription: "A guide to design", licenseType: "single_use",
};

test("digital product forms accept GraphQL metadata fields and all supported licenses", () => {
  for (const licenseType of ["single_use", "multi_use", "lifetime"]) {
    const result = digitalproductSchema.validateSync({ ...product, licenseType });
    assert.equal(result.licenseType, licenseType);
    assert.equal(result.price, 14.95);
    assert.equal(result.metaTitle, product.metaTitle);
    assert.equal(result.metaDescription, product.metaDescription);
  }
  assert.deepEqual(splitValues(" design, , editorial, "), ["design", "editorial"]);
});

test("invalid licenses, metadata, prices and discounts are reported against the form fields", () => {
  const invalid = { ...product, licenseType: "trial", metaTitle: "", metaDescription: "", price: "-1", discount: "101" };
  assert.throws(() => digitalproductSchema.validateSync(invalid, { abortEarly: false }), (error: unknown) => {
    const issues = validationErrors(error);
    assert.ok(issues);
    assert.deepEqual(Object.keys(issues).sort(), ["discount", "licenseType", "metaDescription", "metaTitle", "price"]);
    return true;
  });
  assert.equal(validationErrors(new Error("network")), null);
});
