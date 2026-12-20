import test from "node:test";
import assert from "node:assert/strict";
import { Types } from "mongoose";
import Order = require("../Model/orderModel");
import PhysicalProduct = require("../Model/physicalProductModel");
import DigitalProduct = require("../Model/digitalProductModel");
import walletResolver = require("../GraphQL/Resolver/walletResolver");
import { purchaseSnapshot } from "../Utilities/purchaseFields";
import { priceCart } from "../Services/catalogPricing";
import { purchaseManual, purchaseWallet, warrantyExpiry } from "../Services/purchaseWallet";
import { disposableDatabase } from "./helpers/database";

const id = () => String(new Types.ObjectId());
const customer = (userId = id()) => ({ principalType: "customer", userId, user: { _id: userId } });
const company = id();
const product = {
  title: "Linen jacket", company, SKU: "TEST-JACKET", price: 4, stockQuantity: 3,
  warrantyMonths: 12, manualText: "Wash by hand.\nيُغسل يدويًا.",
};

test("warranties preserve UTC time and clamp month-end including leap years", () => {
  const leap = new Date("2024-01-31T23:59:59Z");
  assert.equal(warrantyExpiry(leap, 1), "2024-02-29T23:59:59.000Z");
  assert.equal(warrantyExpiry(new Date("2024-02-29T10:00:00Z"), 12), "2025-02-28T10:00:00.000Z");
  assert.equal(warrantyExpiry(null, 12), null);
  for (const term of [undefined, null, 0, -1, 1.5, 601]) assert.equal(warrantyExpiry(leap, term), null);
});

test("merchants can clear optional warranty terms without accepting fractional months", async () => {
  const cleared = { ...product, warrantyMonths: null, manualText: null };
  await new PhysicalProduct(cleared).validate();
  await new DigitalProduct({ ...cleared, licenseType: "lifetime", fileSize: "2MB", fileFormat: "PDF" }).validate();
  await assert.rejects(new PhysicalProduct({ ...product, warrantyMonths: 1.5 }).validate(), /warrantyMonths/);
});

test("catalog validates warranty and text limits, merchant text stays company-scoped", async () => {
  await new PhysicalProduct(product).validate();
  await assert.rejects(new PhysicalProduct({ ...product, warrantyMonths: -1 }).validate(), /warrantyMonths/);
  const digital = { ...product, licenseType: "lifetime", fileSize: "2MB", fileFormat: "PDF" };
  await assert.rejects(new DigitalProduct({ ...digital, manualText: "x".repeat(20_001) }).validate(), /manualText/);
  const userId = id();
  const staff = { principalType: "staff", userId, user: { _id: userId, company, role: "Admin" } };
  const { manualText } = walletResolver.PhysicalProduct;
  assert.equal(manualText(product, {}, {}), null);
  assert.equal(manualText(product, {}, customer()), null);
  assert.equal(manualText({ ...product, company: id() }, {}, staff), null);
  assert.equal(manualText(product, {}, staff), product.manualText);
});

test("wallet requires a verified customer before looking up an order or manual", async () => {
  await assert.rejects(purchaseWallet({}, id()), { statusCode: 401 });
  await assert.rejects(purchaseManual({ ...customer(), principalType: "staff" }, id(), id()), { statusCode: 403 });
  await assert.rejects(purchaseManual(customer(), id(), "invalid"), { statusCode: 400 });
});

test("paid line snapshots survive catalog deletion; invoice, manual and warranty stay isolated", {
  skip: process.env.RUN_DB_TESTS !== "true",
}, async t => {
  t.after(await disposableDatabase());
  const buyer = customer();
  const catalog = await PhysicalProduct.create(product);
  const cart = [{ ProductID: catalog._id, quantity: 2 }];
  const priced = await priceCart(cart, { includePurchaseFields: true });
  const [line] = priced.products;
  assert.equal(line.manualText, product.manualText);
  assert.equal((await priceCart(cart)).products[0].manualText, undefined);
  const purchase = await Order.create({
    customer: buyer.userId, paymentStatus: "PAID", currency: "kwd", amountMinor: 990,
    shippingMinor: 100, dutyMinor: 40, taxMinor: 50, deliveryTerms: "DDP",
    shippingAddress: { street: "Seaside Road", unit: "04B", city: "Kuwait City" },
    invoiceIssuer: { name: "Test seller", address: "Test street", taxId: "TEST" },
    inventoryCommittedAt: new Date("2024-01-15T12:00:00Z"),
    deliveredAt: new Date("2024-01-31T12:00:00Z"),
    products: [{
      ...purchaseSnapshot(line), productId: catalog._id, productType: line.productType,
      title: line.title, quantity: line.quantity, unitAmountMinor: line.unitAmountMinor, totalAmountMinor: line.totalAmountMinor,
    }],
  });
  const orderId = String(purchase._id);
  const lineId = String(purchase.products[0]._id);
  await PhysicalProduct.deleteOne({ _id: catalog._id });
  const wallet = await purchaseWallet(buyer, orderId);
  assert.ok(wallet?.invoice);
  assert.equal(wallet.invoice.kind, "TAX_INVOICE");
  assert.equal(wallet.invoice.buyerAddress, "Seaside Road, #04B, Kuwait City");
  assert.equal(wallet.invoice.taxMinor, 50);
  assert.equal(wallet.invoice.scale, 1000);
  assert.equal(wallet.invoice.amountMinor, 990);
  assert.equal(wallet.items[0].hasManual, true);
  assert.equal(wallet.items[0].warrantyExpiresAt, "2025-01-31T12:00:00.000Z");
  assert.equal(await purchaseManual(buyer, orderId, lineId), product.manualText);
  assert.equal(await purchaseWallet(customer(), orderId), null);
  await assert.rejects(purchaseManual(customer(), orderId, lineId), { statusCode: 404 });
  await assert.rejects(purchaseManual(buyer, orderId, id()), { statusCode: 404 });

  await Order.updateOne({ _id: orderId }, { $set: { deliveryTerms: "DAP", amountMinor: 900, paymentStatus: "REFUNDED" } });
  const dap = await purchaseWallet(buyer, orderId);
  assert.equal(dap?.invoice?.kind, "RECEIPT");
  assert.equal(dap?.invoice?.taxMinor, null);
  assert.equal(dap?.invoice?.dutyMinor, 0);
  await Order.updateOne({ _id: orderId }, { $set: { amountMinor: 899 } });
  assert.equal((await purchaseWallet(buyer, orderId))?.invoice, null);
  await Order.updateOne({ _id: orderId }, { $set: { paymentStatus: "PENDING" } });
  assert.equal(await purchaseWallet(buyer, orderId), null);
  await assert.rejects(purchaseManual(buyer, orderId, lineId), { statusCode: 404 });
});
