import test from "node:test";
import assert from "node:assert/strict";
import { careDraft, careInput, toggleConsumable, physicalproductSchema, digitalproductSchema, splitValues, validationErrors } from "../src/utils/validation.ts";
import { searchAttributeChanges, searchAttributeFields } from "../src/utils/merchantCatalog.ts";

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

test("purchase care can be populated or cleared explicitly in both product editors", () => {
  const saved = { warrantyMonths: 24, manualText: "دليل الاستخدام" };
  assert.deepEqual(careInput(careDraft(saved)), saved);
  assert.deepEqual(careInput({ ...careDraft(), manualText: "   " }), { warrantyMonths: null, manualText: null });
  const keys: ("manualText" | "warrantyMonths")[] = ["manualText", "warrantyMonths"];
  for (const fields of [digitalproductSchema.pick(keys), physicalproductSchema.pick(keys)]) {
    for (const months of ["0", "1.5", "601", "foo"]) assert.equal(fields.isValidSync({ warrantyMonths: months }), false);
    for (const months of ["", "1", "600"]) assert.equal(fields.isValidSync({ warrantyMonths: months }), true);
    assert.equal(fields.isValidSync({ manualText: "A".repeat(20001) }), false);
  }
});

test("consumable control changes only the reserved catalog tag and cannot add duplicates", () => {
  const tags = toggleConsumable("beauty, soap, consumable, consumable", true);
  assert.equal(tags, "beauty, soap, consumable");
  assert.equal(toggleConsumable(tags, false), "beauty, soap");
});

test("physical product edits distinguish unknown, same-day delivery and a negative rain resistance claim", () => {
  const fields = physicalproductSchema.pick(["deliveryDays", "rainproof"]);
  const existing = { deliveryDays: 0, rainproof: false };
  const blank = fields.validateSync(searchAttributeFields());
  assert.deepEqual(blank, { deliveryDays: null, rainproof: null });
  assert.deepEqual(searchAttributeChanges(blank), {});
  assert.deepEqual(searchAttributeChanges(blank, existing), blank);
  const loaded = fields.validateSync(searchAttributeFields(existing));
  assert.deepEqual(loaded, existing);
  assert.deepEqual(searchAttributeChanges(loaded, existing), {});
  assert.deepEqual(searchAttributeChanges(loaded), existing);
  assert.deepEqual(searchAttributeChanges({ ...loaded, rainproof: true }, existing), { rainproof: true });
});

test("delivery estimates accept calendar days from 0 to 365, including Arabic digits", () => {
  const days = physicalproductSchema.pick(["deliveryDays"]);
  for (const [deliveryDays, expected] of [["0", 0], ["٣٦٥", 365], ["۲", 2], ["12", 12]]) {
    assert.equal(days.validateSync({ deliveryDays }).deliveryDays, expected);
  }
  for (const deliveryDays of ["-1", "366", "٣٦٦", "2.5", "1e2", "two"]) {
    assert.throws(() => days.validateSync({ deliveryDays }));
  }
});
