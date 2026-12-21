import { test } from "node:test";
import assert from "node:assert/strict";
import { Types } from "mongoose";
import Company = require("../Model/companyModel");
import Permission = require("../Model/permissionModel");
import Product = require("../Model/physicalProductModel");
import resolver = require("../GraphQL/Resolver/productResolver");
import { discoverCatalog, validateFilters } from "../Services/catalogDiscovery";
import { priceCart } from "../Services/catalogPricing";
import { dueCatalogRefresh, refreshCjCatalog, syncCjCatalog } from "../Cj/catalog";
import { CjApiError } from "../Cj/client";
import { cjCatalogRequest } from "../Cj/catalogPolicy";
import { readCjProduct, searchCj, warehouseRow } from "../Cj/catalogSource";
import { disposableDatabase } from "./helpers/database";

const id = "11".repeat(12);
const location = { countryCode: "DE", verifiedWarehouse: 1, totalInventory: 300, cjInventory: 5 };
const variant = {
  pid: "PID-1", vid: "VID-blue", variantKey: "Blue-M", variantSku: "Example-M",
  variantSellPrice: "12.011", inventories: [location], variantImage: "https://cf.cjdropshipping.com/path/blue.png",
};
const detail = {
  pid: variant.pid, status: "3", productNameEn: "$Dress", description: "<div>Woven <b>linen</b></div>",
  productKeyEn: "Color-Size", bigImage: "https://cf.cjdropshipping.com/dress.jpg",
  productImageSet: ["https://cf.cjdropshipping.com/dress.jpg", "https://reads.invalid/tracker.jpg",
    "https://cf.cjdropshipping.com.evil.invalid/1.jpg", "https://cf.cjdropshipping.com/file.svg", "javascript:void(0)"],
  variants: [variant],
};
const options = { countryCode: "DE", keyword: "dress", page: 2, markupBps: 2500 };
const warehouse = "/product/globalWarehouseList";
const page = { content: [{ productList: [{ id: detail.pid }, { id: detail.pid }] }], totalPages: 12 };

test("CJ discovery requires an active European warehouse and uses V2 country, stock and trend criteria", async () => {
  const request = cjCatalogRequest.parse(options);
  const hits = await searchCj({ async get(path, query) {
    if (path === warehouse) return [{ disabled: false, countryCode: "DE" }];
    assert.equal(path, "/product/listV2");
    assert.deepEqual(query, { countryCode: "DE", keyWord: "dress", page: 2, size: 10,
      productFlag: 0, orderBy: 1, sort: "desc", verifiedWarehouse: 1, startWarehouseInventory: 1 });
    return page;
  } }, request);
  assert.deepEqual(hits, { ids: [detail.pid], totalPages: 12 });
  await assert.rejects(searchCj({ get: async () => [{ countryCode: "DE", disabled: true }] }, request), /WAREHOUSE/);
  for (const patch of [{ countryCode: "CN" }, { size: 26 }, { markupBps: -5 }, { markupBps: 20_001 }, { page: 0 }, { keyword: "x".repeat(81) }]) {
    assert.ok(!cjCatalogRequest.safeParse({ ...options, ...patch }).success);
  }
  assert.throws(() => validateFilters({ cjCountryCode: "US" }), { statusCode: 400 });
});

test("CJ rows use only verified warehouse stock, approved products, trusted photos, and variant USD pricing", () => {
  const convert = (stock = [location]) => warehouseRow(detail, { ...variant, inventories: stock }, id, "DE", 2500);
  const row = convert();
  assert.ok(row);
  assert.equal(row.cjCostCents, 1202);
  assert.equal(row.price, 15.03);
  assert.equal(row.stockQuantity, 5);
  assert.equal(row.cjSku, "Example-M");
  assert.deepEqual(row.images, [variant.variantImage, detail.bigImage]);
  assert.equal(row.description, "Woven linen");
  assert.deepEqual([row.colors, row.sizes], [["Blue"], ["M"]]);
  assert.equal(convert([{ ...location, totalInventory: 1 }])?.stockQuantity, 1);
  assert.notEqual(row.SKU, warehouseRow(detail, variant, "22".repeat(12), "DE", 2500)?.SKU);
  for (const stock of [[], [location, location], [{ ...location, countryCode: "CN" }], [{ ...location, cjInventory: 0 }],
    [{ ...location, verifiedWarehouse: 2 }]]) assert.equal(convert(stock), undefined);
  for (const price of ["9-22", "", "1e10", "-4", "0", "999999"]) {
    assert.equal(warehouseRow(detail, { ...variant, variantSellPrice: price }, id, "DE", 100), undefined);
  }
  assert.equal(warehouseRow({ ...detail, status: "0" }, variant, id, "DE", 0), undefined);
});

test("CJ detail falls back to one inventory-by-pid read only when needed and never crosses variants", async () => {
  const paths: string[] = [];
  const item = await readCjProduct({ async get(path) {
    paths.push(path);
    if (path === "/product/query") return { ...detail, variants: [{ ...variant, inventories: undefined }] };
    return { variantInventories: [{ vid: "wrong", inventory: [location] }] };
  } }, detail.pid, "DE");
  assert.deepEqual(paths, ["/product/query", "/product/stock/getInventoryByPid"]);
  assert.deepEqual(item.variants?.[0].inventories, []);
  await assert.rejects(readCjProduct({ get: async () => detail }, "foreign"), /PRODUCT_MISMATCH/);
  await assert.rejects(readCjProduct({ get: async () => ({ ...detail, variants: [variant, variant] }) }, detail.pid), /VARIANT_MISMATCH/);
});

test("CJ page import, local storefront and checkout share a tenant-scoped, fresh, reservation-safe catalog", {
  skip: process.env.RUN_DB_TESTS !== "true", timeout: 45_000,
}, async t => {
  t.after(await disposableDatabase());
  const env = process.env;
  const company = await Company.create({ name: "CJ fixture" });
  const principal = new Types.ObjectId();
  const companyId = company._id.toHexString();
  process.env = { ...env, CJ_ENABLED: "true", CJ_COMPANY_ID: companyId, CJ_REFRESH_MINUTES: "30" };
  t.after(() => { process.env = env; });
  let current = detail;
  let reads = 0;
  const reader = { async get(path: string) {
    if (path === warehouse) return [{ disabled: false, countryCode: "DE" }];
    if (path === "/product/listV2") return page;
    assert.equal(path, "/product/query");
    reads++;
    return current;
  } };
  const input = { ...options, companyId };
  await assert.rejects(syncCjCatalog(reader, { ...input, companyId: id }), /COMPANY/);
  assert.deepEqual(await syncCjCatalog(reader, input), { products: 1, variants: 1, unavailable: 0, totalPages: 12 });
  const product = await Product.findOne({ cjVid: variant.vid }).orFail();
  assert.equal(product.title, "$Dress · Blue-M");
  assert.equal(product.cjCountryCode, "DE");
  assert.equal(product.price, 15.03);
  const products = [{ ProductID: product._id, quantity: 1, color: "Blue", size: "M", cjVid: "forged" }];
  const priced = await priceCart(products, { includePurchaseFields: true });
  assert.equal(priced.products[0].cjVid, variant.vid);
  assert.equal(priced.products[0].cjCompanyId, companyId);
  assert.equal((await priceCart(products)).products[0].cjCountryCode, "DE");
  const discover = (cjCountryCode: string) => discoverCatalog({
    kind: "Physical", pagination: { page: 1, limit: 10 }, filters: { cjCountryCode, colors: ["Red"] },
  });
  assert.equal((await discover("DE")).total, 1);
  assert.equal((await discover("PL")).total, 0);
  const list = () => resolver.Query.physicalProducts(null, { search: "Dress" });
  assert.equal((await list()).total, 1);
  process.env.CJ_ENABLED = "false";
  assert.equal((await list()).total, 0);
  await assert.rejects(priceCart(products), { statusCode: 400 });
  process.env.CJ_ENABLED = "true";
  const permissions = await Permission.insertMany(["Edit", "Delete"].map(label => ({ module: "Products", name: label + " Products" })));
  const ctx = { userId: String(principal), principalType: "staff", user: {
    _id: principal, role: "Admin", company: company._id, permissions: permissions.map(p => p._id),
  } };
  const key = { id: String(product._id) };
  await assert.rejects(resolver.Mutation.updatePhysicalProduct(null, { ...key, input: { price: 1 } }, ctx), { statusCode: 409 });
  await assert.rejects(resolver.Mutation.deletePhysicalProduct(null, key, ctx), { statusCode: 409 });
  await Product.updateOne({ _id: product._id }, { $set: { reservedQuantity: 3, cjSyncedAt: new Date(0) } });
  assert.deepEqual(await dueCatalogRefresh(companyId, 10), [detail.pid]);
  assert.equal((await list()).total, 0);
  await assert.rejects(priceCart(products), { statusCode: 400 });
  assert.equal(await refreshCjCatalog(reader, companyId, { vid: "unseen" }), 0);
  assert.equal(reads, 1);
  await assert.rejects(refreshCjCatalog({ get: async () => { throw new Error("CJ_BUSY"); } },
    companyId, { pid: detail.pid }), /CJ_BUSY/);
  assert.deepEqual(await dueCatalogRefresh(companyId, 10), []);
  assert.equal((await list()).total, 0);
  assert.equal((await Product.findById(product._id).orFail()).cjSyncedAt?.getTime(), 0);
  current = { ...detail, variants: [
    { ...variant, variantSellPrice: "6.00", inventories: [{ ...location, cjInventory: 1 }] },
    { ...variant, vid: "unseen" },
  ] };
  await refreshCjCatalog(reader, companyId, { pid: detail.pid });
  const held = await Product.findById(product._id).orFail();
  assert.equal(held.price, 7.5);
  assert.equal(held.reservedQuantity, 3);
  assert.equal(held.stockQuantity, 3);
  assert.equal(held.status, "Unavailable");
  assert.equal(await Product.countDocuments(), 1);
  assert.deepEqual(await dueCatalogRefresh(companyId, 5), []);
  current = detail;
  await syncCjCatalog(reader, input);
  assert.equal(await Product.countDocuments(), 1);
  assert.equal((await list()).total, 1);
  // Simulate an import already committed by a faster worker after this
  // refresh started. The late result must not replace its price or state.
  await refreshCjCatalog({ async get() {
    await Product.updateOne({ _id: product._id }, { $set: { price: 99, cjSyncedAt: new Date(Date.now() + 1000) } });
    return detail;
  } }, companyId, { vid: variant.vid });
  assert.equal((await Product.findById(product._id).orFail()).price, 99);
  await Product.updateOne({ _id: product._id }, { $set: { cjSyncedAt: new Date(0) } });
  // An upstream failure half-way through a page must not publish the first PID.
  await assert.rejects(syncCjCatalog({ async get(path, query) {
    if (path === "/product/listV2") return { content: [{ productList: [{ id: detail.pid }, { id: "another" }] }], totalPages: 12 };
    if (query?.pid === "another") throw new Error("CJ_BUSY");
    return reader.get(path);
  } }, input), /CJ_BUSY/);
  assert.equal((await Product.findById(product._id).orFail()).price, 99);
  await refreshCjCatalog({ get: async () => { throw new CjApiError("Delisted", 200, 1602002); } },
    companyId, { pid: detail.pid });
  assert.equal((await Product.findById(product._id).orFail()).status, "Unavailable");
  current = { ...detail, variants: [] };
  assert.equal((await syncCjCatalog(reader, input)).products, 0);
  assert.equal((await list()).total, 0);
  assert.equal((await Product.findById(product._id).orFail()).reservedQuantity, 3);
});
