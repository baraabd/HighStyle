import { CI_URI } from "../shared/demo-ci-target.js";
import { disposableDatabase } from "./helpers/database";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { OrderDispatchService, TrackingService } from "../Gulf/shipping";
import { orderBody, checkRemote, methodId, labelBody, parsePurchase, selectVendor } from "../Gulf/shipping/contracts";
import { parcels, advanceShipment } from "../Gulf/shipping/parcels";
import { BrandsGatewayClient, SupplierRejected, SupplierShortage, type SupplierOrder, type SupplierCheckout, type CreateOrder } from "../Gulf/catalog/supplier";
import Order = require("../Model/orderModel");
import Product = require("../Model/physicalProductModel");
import Shipment = require("../Model/shipmentModel");
import Receipt = require("../Model/receiptOutboxModel");
import Customer = require("../Model/customerModel");
import { receiptContent, dispatchReceipts } from "../Services/receiptOutbox";

const order = parsePurchase({
  _id: new mongoose.Types.ObjectId(), bgOrderId: 391, bgVendorId: 27, bgReturnable: true, bgCostCents: 5000, bgShippingCents: 800,
  bgProductId: 29, bgVariationId: 42, bgInvoice: "INV-391", bgHsCode: "640399", carrier: "DHL",
  bgMethodId: "express", shippingAddress: {
    country: "SA", state: "Riyadh", city: "Riyadh", street: "Example road", postalCode: "12345",
  },
  recipientFirst: "Example", recipientLast: "User", phone: "+966501234567", shortAddress: "ABCD1234",
  checkoutEmail: "customer@example.invalid", dispatchAttempts: 0,
  products: [{ quantity: 2, productId: new mongoose.Types.ObjectId() }],
});
const body = orderBody(order);
const remote: SupplierOrder = { ...body, shipping: { ...body.shipping, address_2: order.shortAddress ?? "", state: order.shippingAddress.state, email: order.checkoutEmail }, id: 713, tracking_info: [], status: "on_hold" };
const options: SupplierCheckout = {
  status: "pending", payable: false, totals: { total: "108.00", shipping: "8.00", duties: "0.00" },
  order_id: 713, currency: "EUR", editable: true, vendors: [{ id: 27, selected_method: "standard", own_label: false,
    methods: [{ id: "express", label: "Express", cost: "8.00", own_label: false }], labels: [] }],
};
const pdf = Buffer.from("%PDF-1.6\n%%EOF").toString("base64");
function parcel(status: string, number = "ABC-12345", quantity = 2) {
  return {
    vendor_id: 27, company: "DHL Express", number, status, url: "javascript:alert(1)",
    line_items: [{ ...remote.line_items[0], quantity }],
  };
}

test("Shopwoo address, SKU and invoice checks protect dispatch and reconciliation", () => {
  assert.equal(orderBody(parsePurchase(order)).shipping.address_2, order.shortAddress);
  assert.ok(!Object.hasOwn(orderBody({ ...order, bgVariationId: 0 }).line_items[0], "variation_id"));
  for (const changes of [{ phone: "+971501234567" }, { shortAddress: "1234" }, { bgHsCode: "unknown" }, { bgInvoice: "" }, { products: [] }]) {
    assert.throws(() => parsePurchase({ ...order, ...changes }));
  }
  assert.doesNotThrow(() => checkRemote(order, remote, 713));
  for (const changes of [{ id: 1 }, { order_id: 1 }, { shipping: { ...remote.shipping, city: "Other" } },
    { line_items: [{ ...remote.line_items[0], quantity: 1 }] }]) {
    assert.throws(() => checkRemote(order, { ...remote, ...changes }, 713));
  }
  const linked = { ...parsePurchase(order), externalOrderId: 713 };
  assert.equal(selectVendor(linked, options).id, 27);
  assert.throws(() => selectVendor({ ...linked, bgShippingCents: 750 }, options), /freight changed/);
  assert.throws(() => selectVendor(linked, { ...options, currency: "USD" }), /freight changed/);
  assert.equal(methodId({ ...linked, bgMethodId: "wcpv_{order_id}_{vendor_id}_express" }), "wcpv_713_27_express");
  assert.throws(() => methodId({ ...linked, bgMethodId: "{unknown}" }));
  assert.throws(() => selectVendor({ ...linked, bgMethodId: "unquoted" }, options));
  assert.throws(() => selectVendor({ ...linked, bgVendorId: 12 }, options));
});

test("only a unique quoted method and the selected checkout freight can authorize dispatch", () => {
  const linked = { ...order, externalOrderId: 713 };
  const checkout = structuredClone(options);
  const [vendor] = checkout.vendors;
  checkout.totals.shipping = "8.01";
  assert.equal(selectVendor(linked, checkout), vendor);
  vendor.selected_method = "express";
  assert.throws(() => selectVendor(linked, checkout), /freight changed/);
  checkout.totals.shipping = "8";
  assert.equal(selectVendor(linked, checkout), vendor);
  vendor.methods.push({ ...vendor.methods[0], cost: "8.01" });
  assert.throws(() => selectVendor(linked, checkout), /unavailable/);
});

test("custom labels require a bounded PDF, approved carrier and tracking number", () => {
  assert.deepEqual(labelBody(27, "abc-12345", "DHL", pdf).vendor_ids, [27]);
  for (const args of [["12345", "POST", pdf], ["<img>", "UPS", pdf], ["12345", "FEDEX", "AAAA"],
    ["12345", "DHL", "A".repeat(900004)]]) assert.throws(() => labelBody(27, args[0], args[1], args[2]));
});

test("unknown carriers, line mismatches, duplicate parcels and inflated quantities fail closed", () => {
  const item = parcel("in_transit");
  for (const info of [[item, item], [{ ...item, vendor_id: 13 }], [{ ...item, company: "Mail" }],
    [parcel("unknown")], [parcel("delivered", "ABCDEF", 3)], [{ ...item, line_items: [] }]]) {
    assert.throws(() => parcels(order, { ...remote, tracking_info: info }));
  }
  const [clean] = parcels(order, { ...remote, tracking_info: [item] });
  assert.equal(new URL(clean.trackingUrl).hostname, "www.dhl.com");
  assert.deepEqual(parcels(order, { ...remote, status: "completed" }), []);
});

test("delivery is terminal and exception recovery cannot regress to an old milestone", () => {
  const at = new Date();
  const next = (prior: Parameters<typeof advanceShipment>[0], status: string) => advanceShipment(prior, parcels(order, {
    ...remote, tracking_info: [parcel(status)],
  })[0], at);
  const shipped = next(null, "in_transit");
  assert.ok(shipped);
  assert.equal(shipped.inTransitAt, at);
  assert.equal(shipped.pickedUpAt, undefined);
  assert.equal(next(shipped, "in_transit"), null);
  const delayed = { ...shipped, ...next(shipped, "exception") };
  assert.equal(next(delayed, "pending"), null);
  const resumed = { ...delayed, ...next(delayed, "out_for_delivery") };
  assert.equal(resumed.observation, 3);
  const delivered = next(resumed, "delivered");
  assert.ok(delivered);
  assert.equal(delivered.deliveredAt, at);
  assert.equal(next(delivered, "exception"), null);
});

test("receipts honor currency precision and milestone notices are localized and retry-stable", () => {
  const purchase = { ...order, amountMinor: 12345, products: [{ title: "Bag <small>", quantity: 1 }] };
  for (const currency of ["KWD", "BHD", "OMR", "QAR", "AED", "SAR", "USD"]) {
    const { html } = receiptContent({ ...purchase, currency }, {});
    assert.ok(html.includes(currency) && html.includes("Bag &lt;small&gt;"));
    assert.ok(html.includes(["KWD", "OMR", "BHD"].includes(currency) ? "12.345" : "123.45"));
  }
  const task = { _id: "tracking:abc:1", trackingNumber: "12345678", carrier: "UPS", trackingStatus: "IN_TRANSIT" };
  const arabic = { ...purchase, checkoutSuccessUrl: "https://shop.invalid/ar/page/order-success" };
  const output = receiptContent(arabic, task);
  assert.match(output.html, /dir="rtl"/);
  assert.match(output.html, /الشحنة في الطريق/);
  assert.match(output.html, /https:\/\/www\.ups\.com\/track/);
  assert.equal(receiptContent(arabic, task).messageId, output.messageId);
  assert.notEqual(receiptContent(arabic, { ...task, _id: "tracking:abc:2" }).messageId, output.messageId);
  assert.throws(() => receiptContent(arabic, { ...task, carrier: "__proto__" }));
});

test("dispatch switch is closed by default", async () => {
  const saved = process.env.GULF_DISPATCH_ENABLED;
  delete process.env.GULF_DISPATCH_ENABLED;
  try {
    const service = new OrderDispatchService(new BrandsGatewayClient());
    assert.equal(await service.dispatchPending(), 0);
    await assert.rejects(service.retry(String(order._id)), { statusCode: 503 });
  } finally {
    if (saved !== undefined) process.env.GULF_DISPATCH_ENABLED = saved;
  }
});

const enabled = process.env.RUN_DB_TESTS === "true";
test("a confirmed supplier shortage holds the paid line and blocks retries before any supplier write", {
  skip: !enabled, timeout: 30000,
}, async t => {
  const previous = { ...process.env };
  t.after(() => { process.env = previous; });
  process.env.GULF_DISPATCH_ENABLED = "true";
  t.after(await disposableDatabase());
  const id = String(order._id);
  await Order.create({ ...order, inventoryStatus: "COMMITTED", paymentStatus: "PAID",
    dispatchStatus: "PENDING", paymentLive: true,
    products: [{ ...order.products[0], productType: "PHYSICAL", title: "Test" }] });
  let checks = 0;
  let writes = 0;
  const provider = Object.assign(new BrandsGatewayClient(), {
    recheck: async () => { checks++; throw new SupplierShortage("BG_OUT_OF_STOCK"); },
    createOrder: async () => { writes++; return remote; },
  } satisfies Partial<BrandsGatewayClient>);
  const dispatch = new OrderDispatchService(provider);
  assert.equal(await dispatch.dispatchPending(), 0);
  const held = await Order.findById(id).orFail();
  assert.ok(held.products[0].shortageAt instanceof Date);
  assert.equal(held.dispatchError, "OUT_OF_STOCK");
  assert.equal(await dispatch.retry(id), false);
  assert.deepEqual({ checks, writes }, { checks: 1, writes: 0 });
});

test("MongoDB atomic dispatch, retries and shipment timeline with durable milestone notices", {
  skip: enabled ? false : "Requires a disposable replica set",
}, async () => {
  assert.equal(process.env.MONGODB_TEST_URI, CI_URI);
  const previous = { ...process.env };
  process.env.GULF_DISPATCH_ENABLED = "true";
  process.env.GULF_CUSTOM_LABELS_ENABLED = "true";
  const dispose = await disposableDatabase();
  try {
    const id = String(order._id);
    const customer = await Customer.create({ email: order.checkoutEmail, firstname: "Test", lastname: "Customer", password: randomUUID() });
    await Product.create({ _id: order.products[0].productId, SKU: "BG:45", title: "Test", price: 0,
      stockQuantity: 0, bgSold: 2, company: new mongoose.Types.ObjectId() });
    await Order.create({ ...order, customer: customer._id, dispatchStatus: "PENDING", inventoryStatus: "COMMITTED", paymentStatus: "PAID",
      paymentLive: false, ownLabel: true });
    const checkout = structuredClone(options);
    checkout.vendors[0].own_label = true;
    checkout.vendors[0].methods[0].own_label = true;
    checkout.vendors[0].methods[0].cost = "0.00";
    const result = structuredClone(remote);
    let creates = 0, patches = 0, uploads = 0;
    const provider = Object.assign(new BrandsGatewayClient(), {
      recheck: async () => 2,
      createOrder: async () => {
        creates++;
        if (creates === 1) throw new SupplierRejected("REJECTED");
        throw new Error("CONNECTION_DROPPED_AFTER_SEND");
      },
      getOrder: async () => result,
      getCheckout: async () => checkout,
      patchCheckout: async (target: number, vendor: number, method: string) => {
        assert.deepEqual([target, vendor, method], [713, 27, "express"]);
        patches++;
        checkout.vendors[0].selected_method = method;
        checkout.totals.shipping = "0.00";
        return checkout;
      },
      uploadLabel: async () => { uploads++; },
    } satisfies Partial<BrandsGatewayClient>);
    const dispatch = new OrderDispatchService(provider);
    assert.equal(await dispatch.dispatchPending(), 0);
    await Order.updateOne({ _id: id }, { $set: { paymentLive: true, disputedAt: new Date() } });
    assert.equal(await dispatch.dispatchPending(), 0);
    assert.equal(creates, 0);
    await Order.updateOne({ _id: id }, { $unset: { disputedAt: 1 } });
    assert.equal(await dispatch.dispatchPending(), 0);
    assert.equal((await Order.findById(id).orFail()).dispatchStatus, "RETRY");
    await Promise.all([dispatch.retry(id), dispatch.retry(id)]);
    assert.equal((await Order.findById(id).orFail()).dispatchStatus, "REVIEW");
    assert.equal(await dispatch.retry(id), false);
    assert.equal(creates, 2);
    assert.equal(await dispatch.reconcile(id, 713), true);
    assert.equal(await dispatch.retry(id), true);
    assert.equal(patches, 1);
    await Promise.all([1, 2].map(() => dispatch.uploadLabel(id, "ABC-12345", "DHL", pdf)));
    assert.equal(uploads, 1);
    const tracking = new TrackingService(provider);
    result.status = "completed";
    assert.equal(await tracking.poll(), 1);
    assert.equal((await Order.findById(id).orFail()).orderStatus, "PENDING");
    result.tracking_info = [parcel("delivered", "FIRST001", 1), parcel("in_transit", "SECOND001", 1)];
    assert.equal(await tracking.pollOrder(id), true);
    assert.equal((await Order.findById(id).orFail()).orderStatus, "SHIPPED");
    assert.equal((await Order.findById(id).orFail()).deliveredAt, undefined);
    assert.equal(await Receipt.countDocuments(), 2);
    result.tracking_info[1].status = "pending";
    assert.equal(await tracking.pollOrder(id), true);
    assert.equal(await Receipt.countDocuments(), 2);
    // The supplier can omit completed parcels from later snapshots.
    result.tracking_info = [parcel("delivered", "SECOND001", 1)];
    await Promise.all([tracking.pollOrder(id), tracking.pollOrder(id)]);
    const done = await Order.findById(id).orFail();
    assert.equal(done.orderStatus, "DELIVERED");
    assert.ok(done.deliveredAt instanceof Date);
    assert.ok(done.dispatchLog);
    assert.deepEqual(done.dispatchLog.map(item => item.split(" ")[1]), [
      "SENDING", "SUPPLIER_REJECTED", "SENDING", "UNCONFIRMED_POST", "RECONCILED",
      "METHOD_SELECTED", "LABEL_SENDING", "LABEL_SENT",
    ]);
    assert.ok(done.dispatchLog.every(item => /^\d{4}-[\dT:.-]+Z [A-Z_]+$/.test(item)));
    assert.equal(await tracking.pollOrder(id), false);
    assert.equal(await Shipment.countDocuments({ status: "DELIVERED" }), 2);
    assert.equal(await Receipt.countDocuments({ trackingStatus: "DELIVERED" }), 2);
    assert.equal(await Receipt.countDocuments(), 3);
    const messages: { messageId: string; to: string; subject: string }[] = [];
    const transport = { sendMail: async (data: typeof messages[number]) => { messages.push(data); } };
    assert.equal(await dispatchReceipts(transport), 3);
    assert.equal(await dispatchReceipts(transport), 0);
    assert.equal(new Set(messages.map(item => item.messageId)).size, 3);
    assert.ok(messages.every(item => item.to === order.checkoutEmail && !item.subject.includes("payment")));
    assert.equal((await Product.findById(order.products[0].productId).orFail()).bgSold, 0);

    // A failed checkout-options request must not turn a successful POST into a duplicate.
    const queued = { ...order, _id: new mongoose.Types.ObjectId(), bgOrderId: 392,
      dispatchStatus: "PENDING" as const, inventoryStatus: "COMMITTED" as const, paymentStatus: "PAID" as const,
      paymentLive: true, bgMethodId: "express_{order_id}_{vendor_id}" };
    await Order.create(queued);
    let writes = 0, lookups = 0;
    const healthy = new OrderDispatchService(Object.assign(new BrandsGatewayClient(), {
      recheck: async () => 2,
      createOrder: async (body: CreateOrder) => {
        writes++;
        return { ...body, shipping: remote.shipping, id: 714, status: "on_hold", tracking_info: [] };
      },
      getCheckout: async () => {
        if (++lookups === 1) throw new Error("CONNECTION_DROPPED_BEFORE_LOOKUP");
        if (lookups === 2) await Order.updateOne({ _id: queued._id }, { $set: { disputedAt: new Date() } });
        const selected_method = lookups === 2 ? "standard" : "express_714_27";
        return { ...options, order_id: 714, currency: "EUR", vendors: [{ ...options.vendors[0], selected_method,
          methods: [{ id: "express_714_27", label: "Express", cost: "8.00", own_label: false }] }] };
      },
      patchCheckout: async () => { patches++; return options; },
    } satisfies Partial<BrandsGatewayClient>));
    await Promise.all([healthy.dispatchPending(), healthy.dispatchPending()]);
    const ack = await Order.findById(queued._id).orFail();
    assert.equal(ack.externalOrderId, 714);
    assert.equal(ack.dispatchError, "VERIFY_METHOD");
    assert.equal(await healthy.retry(String(ack._id)), false);
    assert.equal(patches, 1, "A disputed purchase must not change the supplier checkout");
    assert.equal((await Order.findById(ack._id).orFail()).dispatchError, "VERIFY_METHOD");
    await Order.updateOne({ _id: queued._id }, { $unset: { disputedAt: 1 } });
    assert.equal(await healthy.retry(String(ack._id)), true);
    assert.equal((await Order.findById(ack._id).orFail()).dispatchError, undefined);
    const stale = await Order.create({ ...queued, _id: new mongoose.Types.ObjectId(), bgOrderId: 393,
      dispatchStatus: "SENDING", dispatchAfter: new Date(0), dispatchClaim: "lost-worker" });
    assert.equal(await healthy.dispatchPending(), 0);
    assert.equal((await Order.findById(stale._id).orFail()).dispatchStatus, "REVIEW");
    assert.equal(writes, 1);
  } finally {
    await dispose();
    for (const key of ["GULF_DISPATCH_ENABLED", "GULF_CUSTOM_LABELS_ENABLED"]) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});
