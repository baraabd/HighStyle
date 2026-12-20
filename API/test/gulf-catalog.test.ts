import { CI_URI } from "../shared/demo-ci-target.js";
import { z } from "zod";
import { disposableDatabase } from "./helpers/database";

import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { BrandsGatewayClient, CatalogSyncService, FeedService, SupplierRejected } from "../Gulf/catalog";
import Product = require("../Model/physicalProductModel");
import Run = require("../Model/syncRunModel");

const env = { BG_VENDOR_IDS: "11,12", BG_STORE_ID: "23", BG_API_TOKEN: "test-token", GULF_CATALOG_SOURCE: "REST" };
const approved = { APP_ENV: "production", LIVE_PAYMENTS_APPROVED: "true", STRIPE_MODE: "live", BG_WRITES_APPROVED: "true" };
function configure(t: test.TestContext) {
  const previous = { ...process.env };
  Object.assign(process.env, env);
  delete process.env.BG_FEED_URL;
  delete process.env.BG_FEED_HOST;
  delete process.env.BG_CSV_VERSION;
  t.after(() => { process.env = previous; });
}
const product = {
  id: 5, sku: "parent", name: "$New Linen", vendor: { id: 11 },
  regular_price: 40.1, in_stock: true, stock_quantity: 4, type: "variable",
  images: [{ src: "https://cdn.example/1" }], condition: { name: "New" }, hs_code: "6109.10",
  variations: [
    { id: 7, sku: "linen-M", regular_price: 40.1, sale_price: 38.99, barcode: "0012345678905",
      in_stock: true, stock_quantity: 4, attributes: [{ name: "Size", option: "M" }] },
    { id: 8, sku: "linen-S", regular_price: 40.1, in_stock: false, stock_quantity: 5 },
  ],
};
const snapshot = (items: readonly unknown[], total = items.length) => Response.json(items, {
  headers: { "X-SW-TotalPages": "1", "X-SW-Total": String(total) },
});
const order: import("../Gulf/catalog").CreateOrder = {
  order_id: 101, line_items: [{ product_id: 5, variation_id: 7, quantity: 1 }],
  shipping: { first_name: "Test", last_name: "Customer", city: "Riyadh", country: "SA",
    address_1: "Example", address_2: "RAGI2929", postcode: "12345", phone: "+966555555555" },
};

test("Shopwoo imports flat variants once, preserves EAN, limits origins and flags excluded items", async t => {
  configure(t);
  const responses = [
    product, { ...product, vendor: { id: 13 } },
    { ...product, type: "simple", id: 9, sku: "vintage", condition: { name: "Pre-loved" }, variations: [] },
  ];
  const mocked = t.mock.method(globalThis, "fetch", async () => snapshot(responses));
  const rows = await Array.fromAsync(new BrandsGatewayClient().catalog());
  const [url, options] = mocked.mock.calls[0].arguments;
  assert.ok(url instanceof URL && options);
  assert.equal(url.origin + url.pathname, "https://nova.shopwoo.com/api/v1/products");
  assert.equal(url.searchParams.get("store_id"), "23");
  assert.equal(new Headers(options.headers).get("Authorization"), "Bearer test-token");
  assert.equal(options.redirect, "manual");
  assert.deepEqual(rows.map(row => row.SKU), ["BG:linen-M", "BG:linen-S", "BG:vintage"]);
  assert.deepEqual(rows.map(row => row.stockQuantity), [4, 0, 4]);
  assert.deepEqual(rows.map(row => row.bgReturnable), [true, true, false]);
  assert.equal(rows[0].bgCostCents, 3899);
  assert.equal(rows[0].bgEan, "0012345678905");
  assert.equal(rows[0].bgHsCode, "610910");
  assert.deepEqual(rows[0].sizes, ["M"]);
  assert.deepEqual(rows[0].images, ["https://cdn.example/1"]);
});

test("Cart rechecks fail closed for wrong variants, changed costs, insufficient stock and mismatched product", async t => {
  configure(t);
  t.mock.method(globalThis, "fetch", async () => Response.json(product));
  const client = new BrandsGatewayClient();
  const check = client.recheck.bind(client);
  await check(5, 7, 4, 3899);
  await assert.rejects(check(5, 7, 5, 3899), /OUT_OF_STOCK/);
  await assert.rejects(check(5, 8, 1, 4010), /OUT_OF_STOCK/);
  await assert.rejects(check(6, 7, 1, 3899), /OUT_OF_STOCK/);
  await assert.rejects(check(5, 7, 1, 3900), /PRICE_CHANGED/);
  const expected = { SKU: "BG:linen-M", bgReturnable: true, bgHsCode: "610910", bgVendorId: 11 };
  await check(5, 7, 1, 3899, expected);
  await assert.rejects(check(5, 7, 1, 3899, { ...expected, bgReturnable: false }), /PRODUCT_CHANGED/);
  await assert.rejects(check(5, 0, 1, 4010), /OUT_OF_STOCK/);
});

test("Safe reads retry transient failures, incomplete snapshots are rejected", async t => {
  configure(t);
  let count = 0;
  t.mock.method(globalThis, "fetch", async () => {
    count++;
    return count === 1 ? new Response("", { status: 429 }) : snapshot([product], 2);
  });
  await assert.rejects(Array.fromAsync(new BrandsGatewayClient().catalog()), /INCOMPLETE_SNAPSHOT/);
  assert.equal(count, 2);
});

test("Missing credentials and missing write authorizations prevent transport before side effects", async t => {
  configure(t);
  const mocked = t.mock.method(globalThis, "fetch", async () => assert.fail("Unexpected supplier request"));
  const client = new BrandsGatewayClient();
  for (const key of Object.keys(approved)) {
    Object.assign(process.env, approved);
    delete process.env[key];
    await assert.rejects(client.createOrder(order), /WRITES_DISABLED/);
    await assert.rejects(client.patchCheckout(5, 11, "method"), /WRITES_DISABLED/);
    const pdf = Buffer.from("%PDF-1.6\n%%EOF").toString("base64");
    await assert.rejects(client.uploadLabel(5, { vendor_ids: [11], shipping_company: "dhl", tracking_number: "0012345",
      file_name: "label.pdf", file_type: "application/pdf", file: pdf }), /WRITES_DISABLED/);
  }
  delete process.env.BG_API_TOKEN;
  await assert.rejects(client.getOrder(5), /BG_CREDENTIALS_REQUIRED/);
  assert.equal(mocked.mock.calls.length, 0);
});

test("Supplier POST is attempted once and uncertain success is never classified as a definite refusal", async t => {
  configure(t);
  let response = new Response("", { status: 502 });
  const mocked = t.mock.method(globalThis, "fetch", async () => response);
  Object.assign(process.env, approved);
  const send = () => new BrandsGatewayClient().createOrder(order);
  await assert.rejects(send(), /UNCONFIRMED_RESPONSE/);
  assert.equal(mocked.mock.calls.length, 1);
  response = Response.json({ id: 1 });
  await assert.rejects(send(), error => error instanceof Error && !(error instanceof SupplierRejected) && /INVALID_RESPONSE/.test(error.message));
  response = new Response("", { status: 422 });
  await assert.rejects(send(), SupplierRejected);
  response = Response.json({ ...order, id: 15, status: "pending" });
  assert.equal((await send()).id, 15);
  const [url, options] = mocked.mock.calls[0].arguments;
  assert.ok(url instanceof URL && options);
  assert.equal(url.pathname, "/api/v1/orders");
  assert.equal(options.method, "POST");
  assert.ok(typeof options.body === "string");
  assert.deepEqual(z.object({ line_items: z.array(z.unknown()) }).parse(JSON.parse(options.body)).line_items, order.line_items);
});

test("Shopwoo checkout, PDF upload and tracking contracts verify supplier identifiers and method selection", async t => {
  configure(t);
  const method = { id: "seller-label", label: "Own label", cost: "0.00", own_label: true };
  const label = { tracking_number: "0012345", vendor_id: 11, shipping_company: "dhl" };
  const checkout = {
    order_id: 9, status: "pending", currency: "EUR", editable: true, payable: false,
    totals: { total: "38.99", shipping: "0.00", duties: "0.00" },
    vendors: [{ id: 11, methods: [method], labels: [], own_label: true, selected_method: method.id }],
  };
  let response: object = checkout;
  const mocked = t.mock.method(globalThis, "fetch", async () => Response.json(response));
  Object.assign(process.env, approved);
  assert.deepEqual(await new BrandsGatewayClient().getCheckout(9), checkout);
  await assert.rejects(new BrandsGatewayClient().getCheckout(8), /WRONG_ORDER/);
  await new BrandsGatewayClient().patchCheckout(9, 11, method.id);
  const [path, patch] = mocked.mock.calls[2].arguments;
  assert.ok(path instanceof URL && patch && typeof patch.body === "string");
  assert.equal(path.pathname, "/api/v1/orders/9/checkout");
  assert.equal(patch.method, "PATCH");
  assert.deepEqual(JSON.parse(patch.body), { shipping_methods: [{ vendor_id: 11, method_id: method.id }] });
  const body: import("../Gulf/catalog").UploadLabel = { vendor_ids: [11], shipping_company: "dhl", tracking_number: label.tracking_number,
    file_name: "label.pdf", file_type: "application/pdf", file: Buffer.from("%PDF-1.6\n%%EOF").toString("base64") };
  response = { labels: [{ id: 1, ...label }] };
  await new BrandsGatewayClient().uploadLabel(9, body);
  await assert.rejects(new BrandsGatewayClient().uploadLabel(9, { ...body, vendor_ids: [12] }), /UNCONFIRMED_LABEL/);
  response = { ...order, id: 9, status: "completed", tracking_info: [{ vendor_id: 11, company: "DHL",
    status: "in_transit", number: label.tracking_number, line_items: order.line_items }] };
  assert.equal((await new BrandsGatewayClient().getOrder(9)).tracking_info[0].status, "in_transit");
  await assert.rejects(new BrandsGatewayClient().getOrder(7), /WRONG_ORDER/);
});

function fragmented(text: string) {
  const source = Buffer.from(text);
  return new Response(new ReadableStream({
    start(controller) {
      for (let i = 0; i < source.length; i += 5) controller.enqueue(source.subarray(i, i + 5));
      controller.close();
    },
  }));
}
const csv = 'product_id,vendor_id,sku,name,regular_price,stock_quantity,condition\n4,11,abc,"فستان, أزرق",11.99,2,New\n';
const xml = '<products><product><product_id>4</product_id><vendor_id>11</vendor_id><sku>abc</sku>' +
  '<name><![CDATA[فستان, أزرق]]></name><regular_price>11.99</regular_price><stock_quantity>2</stock_quantity>' +
  '<condition>New</condition></product></products>';

test("Chunked CSV and XML give equivalent products; malformed input and DTDs fail closed", async t => {
  configure(t);
  process.env.BG_FEED_URL = "https://feed.example/products";
  let contents: string;
  const mocked = t.mock.method(globalThis, "fetch", async () => fragmented(contents));
  const service = new FeedService(new BrandsGatewayClient());
  const read = (format: "CSV" | "XML", value: string) => {
    contents = value;
    return Array.fromAsync(service.read(format));
  };
  const expected = await read("CSV", csv);
  assert.equal(expected[0].title, "فستان, أزرق");
  assert.equal(expected[0].bgCostCents, 1199);
  assert.deepEqual(await read("XML", xml), expected);
  await assert.rejects(read("XML", "<!DOCTYPE products>" + xml), /BG_INVALID_XML/);
  await assert.rejects(read("XML", xml.replace("<sku>", "<sku>duplicate</sku><sku>")), /BG_INVALID_XML/);
  await assert.rejects(read("CSV", csv.replace("11.99", "-1")));
  await assert.rejects(read("CSV", csv.replace("name,", "sku,")), /BG_CSV_COLUMNS/);
  assert.equal(mocked.mock.calls[0].arguments[1]?.headers, undefined);
});

test("CSV download only follows configured HTTPS hosts without forwarding supplier credentials", async t => {
  configure(t);
  const mocked = t.mock.method(globalThis, "fetch", async (url: URL) => url.hostname === "nova.shopwoo.com"
    ? Response.redirect("https://cdn.example/signed.csv", 302) : fragmented(csv));
  const read = () => Array.fromAsync(new FeedService(new BrandsGatewayClient()).read("CSV"));
  await assert.rejects(read(), /BG_FEED_REDIRECT/);
  assert.equal(mocked.mock.calls.length, 1);
  process.env.BG_FEED_HOST = "cdn.example";
  assert.equal((await read()).length, 1);
  assert.equal(mocked.mock.calls[2].arguments[1]?.headers, undefined);
});

test("MongoDB sync lease, reservations, committed stock, safe expiry and catalog retirement", {
  skip: process.env.RUN_DB_TESTS !== "true", timeout: 30000,
}, async t => {
  configure(t);
  assert.equal(process.env.MONGODB_TEST_URI, CI_URI);
  const company = new mongoose.Types.ObjectId();
  process.env.GULF_COMPANY_ID = String(company);
  const dispose = await disposableDatabase();
  try {
    let items = [product];
    let unblock!: () => void;
    const wait = new Promise<void>(resolve => { unblock = resolve; });
    let entered!: () => void;
    const started = new Promise<void>(resolve => { entered = resolve; });
    t.mock.method(globalThis, "fetch", async () => { entered(); await wait; return snapshot(items); });
    const client = new BrandsGatewayClient();
    const sync = () => new CatalogSyncService(client, new FeedService(client)).sync();
    const inFlight = sync();
    await Promise.race([inFlight, started]);
    try {
      await assert.rejects(sync(), /BG_SYNC_BUSY/);
    } finally { unblock(); }
    assert.equal((await inFlight).count, 2);
    const first = await Product.findOne({ SKU: "BG:linen-M" }).orFail();
    assert.equal(first.title, "$New Linen");
    assert.equal(first.stockQuantity, 4);
    assert.equal(first.bgRunId?.toString(), (await Run.findOne({ status: "SUCCEEDED" }).orFail()).id);
    await Product.updateOne({ _id: first._id }, { $set: { reservedQuantity: 2, bgSold: 1 } });
    await sync();
    assert.equal((await Product.findById(first._id).orFail()).stockQuantity, 3);
    items = [];
    await assert.rejects(sync(), /INCOMPLETE_SNAPSHOT/);
    assert.equal((await Product.findById(first._id).orFail()).status, "Available");
    items = [product, product];
    await assert.rejects(sync(), /DUPLICATE_SKU/);
    assert.equal(await Run.countDocuments({ activeKey: { $exists: true } }), 0);
    items = [{ ...product, variations: [{ ...product.variations[1], in_stock: true }] }];
    await Run.create({ company, activeKey: "BG:" + company, source: "REST", status: "RUNNING", leaseUntil: new Date(0) });
    await sync();
    assert.equal(await Run.countDocuments({ errorCode: "BG_LEASE_EXPIRED" }), 1);
    const retired = await Product.findById(first._id).orFail();
    assert.equal(retired.status, "Unavailable");
    assert.equal(retired.stockQuantity, retired.reservedQuantity);
    assert.equal(await Product.countDocuments(), 2);
  } finally {
    await dispose();
  }
});

test("A malformed feed or a late unique-index conflict preserves the entire published snapshot", {
  skip: process.env.RUN_DB_TESTS !== "true", timeout: 30000,
}, async t => {
  configure(t);
  process.env.GULF_COMPANY_ID = String(new mongoose.Types.ObjectId());
  process.env.GULF_CATALOG_SOURCE = "CSV";
  process.env.BG_FEED_URL = "https://feed.example/catalog.csv";
  t.after(await disposableDatabase());
  let feed = csv;
  const download = t.mock.method(globalThis, "fetch", async () => new Response(feed));
  const client = new BrandsGatewayClient();
  const catalog = new CatalogSyncService(client, new FeedService(client));
  const initial = await catalog.sync();
  const published = await Product.find().lean();
  assert.equal(published.length, 1);
  assert.equal(String(published[0].bgRunId), initial.id);

  const firstBatch = csv.replace("11.99", "25.00") + Array.from({ length: 99 },
    (_, index) => String(index + 5) + ",11,style-" + index + ",Shirt,4.00,2,New\n").join("");
  for (const [lastRow, errorCode] of [
    ["104,11,last,Shirt,broken,1,New", "BG_INVALID_RECORD"],
    ["104,11,abc,Shirt,1.00,1,New", "BG_DUPLICATE_SKU"],
    ["4,11,changed,Shirt,1.00,1,New", "BG_SKU_CONFLICT"],
  ]) {
    feed = firstBatch + lastRow;
    await assert.rejects(catalog.sync(), { message: errorCode });
    assert.deepEqual(await Product.find().lean(), published);
    assert.equal(await Run.countDocuments({ status: "FAILED", errorCode }), 1);
    assert.equal(await Run.countDocuments({ activeKey: { $exists: true } }), 0);
  }
  feed = firstBatch + "104,11,last,Shirt,1.00,1,New";
  const timeout = t.mock.method(Product.collection, "bulkWrite", async () => {
    throw Object.assign(new Error("MaxTimeMSExpired"), { code: 50 });
  });
  await assert.rejects(catalog.sync(), { message: "BG_PUBLISH_TIMEOUT" });
  assert.deepEqual(await Product.find().lean(), published);
  assert.equal(await Run.countDocuments({ status: "FAILED", errorCode: "BG_PUBLISH_TIMEOUT" }), 1);
  timeout.mock.restore();
  download.mock.mockImplementationOnce(async () => {
    await Run.updateOne({ status: "RUNNING" }, { $set: { leaseUntil: new Date(0) } });
    return new Response(feed);
  });
  await assert.rejects(catalog.sync(), { message: "BG_LEASE_EXPIRED" });
  assert.deepEqual(await Product.find().lean(), published);
  const updated = await catalog.sync();
  assert.equal(updated.count, 101);
  assert.equal(await Product.countDocuments({ bgRunId: updated.id }), updated.count);
  assert.equal((await Product.findById(published[0]._id).orFail()).bgCostCents, 2500);
});
