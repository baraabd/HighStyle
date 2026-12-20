import assert from "node:assert/strict";
import test from "node:test";
import {
  catalogParams,
  initialCatalog,
  parsePrice,
  priceRange,
  readCatalog,
  updateCatalog,
  type CatalogState,
} from "../components/catalog/catalogState.ts";

const categoryId = "0123456789abcdef01234567";

test("price input supports local digits, decimal separators and optional bounds", () => {
  assert.equal(parsePrice("   "), undefined);
  assert.equal(parsePrice(" ٠ "), 0);
  assert.equal(parsePrice("١٢٣٫٤٥"), 123.45);
  assert.equal(parsePrice("۱۲,۵"), 12.5);
  assert.equal(parsePrice(".75"), 0.75);
  assert.equal(parsePrice("1000000.00"), 1_000_000);
  assert.deepEqual(priceRange("", "0"), { minPrice: undefined, maxPrice: 0 });
  assert.deepEqual(priceRange("9", ""), { minPrice: 9, maxPrice: undefined });
  assert.deepEqual(priceRange("١٠", "10.00"), { minPrice: 10, maxPrice: 10 });
});

test("invalid amounts and reversed price ranges have distinct validation errors", () => {
  for (const raw of ["-1", "1.234", "1,2.3", "1000000.01", "1e2", "NaN", "5 USD"]) {
    assert.equal(parsePrice(raw), null, raw);
  }
  assert.deepEqual(priceRange("5", "1.001"), { error: "invalidPrice" });
  assert.deepEqual(priceRange("١٢٫٥", "12.49"), { error: "invalidRange" });
});

test("shareable URLs preserve search text, category, filters, order and page", () => {
  const state: CatalogState = {
    search: "عباية + قطن & كتان",
    categoryId,
    kind: "digital",
    sort: "priceLow",
    page: 3,
    minPrice: 0,
    maxPrice: 99.95,
    minRating: 4,
    inStock: true,
    onSale: true,
  };
  const query = catalogParams(state);
  assert.deepEqual(query, {
    q: state.search, category: categoryId, kind: "digital", sort: "priceLow", page: "3",
    min: "0", max: "99.95", rating: "4", stock: "1", sale: "1",
  });
  const url = new URL("https://example.test/?" + new URLSearchParams(query));
  assert.deepEqual(readCatalog(Object.fromEntries(url.searchParams)), state);
});

test("canonical URLs omit defaults, normalize localized prices and trim the query", () => {
  assert.deepEqual(catalogParams(initialCatalog), {});
  const state = readCatalog({
    q: "  سترة  ", min: "١٢٫٥٠", max: "25,00", kind: "physical", sort: "featured",
    stock: "0", sale: "0", page: "1", unrelated: "discard",
  });
  assert.deepEqual(catalogParams(state), { q: "سترة", min: "12.5", max: "25" });
  assert.equal(readCatalog({ q: "  " + "س".repeat(121) }).search, "س".repeat(120));
});

test("malformed and repeated URL values fall back without dropping valid filters", () => {
  const state = readCatalog({
    q: ["first", "second"], category: [categoryId, categoryId], kind: "other",
    sort: "unknown", page: ["2", "3"], min: "90", max: "20", rating: "4.5",
    stock: "true", sale: "1",
  });
  assert.deepEqual(catalogParams(state), { sale: "1" });
  assert.deepEqual(catalogParams(readCatalog({ min: "-1", max: "25", stock: "1" })), { stock: "1" });
  assert.equal(readCatalog({ category: "z".repeat(24) }).categoryId, undefined);
  assert.equal(readCatalog({ category: categoryId.slice(1) }).categoryId, undefined);
});

test("page and rating parameters stay within their supported bounds", () => {
  for (const page of ["0", "-2", "1.5", "Infinity", "2147483648"]) {
    assert.equal(readCatalog({ page }).page, 1, page);
  }
  assert.equal(readCatalog({ page: "2147483647" }).page, 2_147_483_647);
  for (const rating of ["0", "6", "04", "3.5"]) {
    assert.equal(readCatalog({ rating }).minRating, undefined, rating);
  }
  assert.equal(readCatalog({ rating: "1" }).minRating, 1);
  assert.equal(readCatalog({ rating: "5" }).minRating, 5);
});

test("changing search, sort or filters returns to page one without mutating the previous page", () => {
  const current = Object.freeze({ ...initialCatalog, categoryId, page: 4, minPrice: 25 });
  const changes: Partial<CatalogState>[] = [
    { search: "coat" }, { sort: "priceHigh" }, { inStock: true }, { minPrice: undefined },
    { categoryId: undefined }, { onSale: true },
  ];
  for (const change of changes) {
    assert.deepEqual(updateCatalog(current, change), { ...current, ...change, page: 1 });
  }
  assert.deepEqual(updateCatalog(current, { page: 5 }), { ...current, page: 5 });
});

test("switching product kind drops the previous category but retains other filters", () => {
  const current = { ...initialCatalog, categoryId, page: 3, minRating: 4, onSale: true };
  const digital = updateCatalog(current, { kind: "digital" });
  assert.deepEqual(catalogParams(digital), { kind: "digital", rating: "4", sale: "1" });
  assert.equal(updateCatalog(current, { kind: "physical" }).categoryId, categoryId);
});
