import test from "node:test";
import assert from "node:assert/strict";
import { Types } from "mongoose";
import { rankAlternatives } from "../Domain/stockAlternatives";
import { stockExceptionResolvers } from "../Services/stockExceptions";
import sales = require("../GraphQL/Resolver/salesResolver");
import Order = require("../Model/orderModel");
import Product = require("../Model/physicalProductModel");
import Permission = require("../Model/permissionModel");
import { disposableDatabase } from "./helpers/database";

const item = {
  _id: "a", status: "Available", title: "Linen jacket", sizes: ["M"], colors: ["Blue"],
  stockQuantity: 3, reservedQuantity: 1,
};
const line = { productId: "original", quantity: 2, size: "M", color: "Blue" };

test("alternatives require the requested size and free units, with colour before stable ID", () => {
  const candidates = [
    { ...item, _id: "b" }, { ...item, colors: ["Red"] },
    { ...item, _id: "c", sizes: ["L"] }, { ...item, _id: "d", reservedQuantity: 2 },
    { ...item, _id: "original" }, { ...item, _id: "e", status: "Unavailable" },
    { ...item, _id: "f", reservedQuantity: -1 },
  ];
  assert.deepEqual(rankAlternatives(line, candidates).map(option => option.productId), ["b", "a"]);
  assert.deepEqual(rankAlternatives({ ...line, quantity: 0 }, candidates), []);
  assert.deepEqual(rankAlternatives({ ...line, size: "" }, candidates), []);
  assert.equal(rankAlternatives(line, ["a", "b", "c", "d"].map(_id => ({ ...item, _id }))).length, 3);
});

test("customer stock requests are scoped to a verified customer before loading any order", async () => {
  const orderId = new Types.ObjectId().toString();
  await assert.rejects(stockExceptionResolvers.Query.myStockExceptions(null, { orderId }, {}), { statusCode: 401 });
});

test("only reported paid lines offer same-company alternatives and preference does not settle a swap", {
  skip: process.env.RUN_DB_TESTS !== "true", timeout: 30000,
}, async t => {
  t.after(await disposableDatabase());
  const company = new Types.ObjectId();
  const foreign = new Types.ObjectId();
  const category = new Types.ObjectId();
  const customer = new Types.ObjectId();
  const staffId = new Types.ObjectId();
  const permissions = await Permission.create([
    { module: "Sales", name: "View Sales" }, { module: "Products", name: "Edit Products" },
  ]);
  const staff = { principalType: "staff", userId: String(staffId),
    user: { _id: staffId, company, permissions: permissions.map(entry => entry._id), role: "User" } };
  const buyer = (id: Types.ObjectId) => ({ principalType: "customer", userId: String(id), user: { _id: id } });
  const seed = { title: item.title, sizes: item.sizes, colors: item.colors, stockQuantity: 3, company, category, price: 99 };
  await Product.insertMany(Array.from({ length: 42 }, (_, index) => ({
    ...seed, SKU: "wrong-" + index, sizes: index % 2 ? ["L"] : ["M"], stockQuantity: index % 2 ? 3 : 1,
  })));
  const [original, choice, other] = await Product.create([
    { ...seed, SKU: "sold", stockQuantity: 0 }, { ...seed, SKU: "free" }, { ...seed, SKU: "other", company: foreign },
  ]);
  const order = await Order.create({ customer, paymentStatus: "PAID", inventoryStatus: "COMMITTED", amountMinor: 19800,
    products: [{ ...line, productId: original._id, productType: "PHYSICAL", title: item.title }] });
  const ids = { orderId: String(order._id), lineId: String(order.products[0]._id) };
  const { Query, Mutation } = stockExceptionResolvers;
  const mine = () => Query.myStockExceptions(null, ids, buyer(customer));
  const select = (productId: string) => Mutation.requestAlternative(null, { ...ids, productId }, buyer(customer));
  assert.deepEqual(await mine(), [], "selling the last unit is not a shortage");
  assert.deepEqual(await Query.merchantStockLines(null, ids, { ...staff, user: { ...staff.user, company: foreign } }), []);
  await assert.rejects(Mutation.markStockException(null, { ...ids, reported: true },
    { ...staff, user: { ...staff.user, permissions: [] } }), { statusCode: 403 });
  assert.equal(await Mutation.markStockException(null, { ...ids, reported: true }, staff), true);
  await assert.rejects(sales.Mutation.updateOrderStatus(null, {
    orderId: ids.orderId, orderStatus: "SHIPPED", paymentStatus: "PAID",
  }), { statusCode: 409 });
  assert.equal((await Order.findById(order._id).orFail()).orderStatus, "PENDING");
  assert.deepEqual(await Query.myStockExceptions(null, ids, buyer(new Types.ObjectId())), []);
  assert.deepEqual((await mine())[0].alternatives.map(entry => entry.productId), [String(choice._id)]);
  await assert.rejects(select(String(other._id)), { statusCode: 409 });
  assert.equal(await select(String(choice._id)), true);
  const [incident] = await Query.merchantStockLines(null, {}, staff);
  assert.equal(incident.requestedProductId, String(choice._id));
  const stored = await Order.findById(order._id).orFail();
  assert.equal(stored.amountMinor, 19800);
  assert.equal(String(stored.products[0].productId), String(original._id));
  assert.equal((await Product.findById(choice._id).orFail()).reservedQuantity, 0);
  await Product.updateOne({ _id: choice._id }, { $set: { reservedQuantity: 3 } });
  await assert.rejects(select(String(choice._id)), { statusCode: 409 });
  assert.equal(await Mutation.markStockException(null, { ...ids, reported: false }, staff), true);
  assert.deepEqual(await mine(), []);
  await assert.rejects(select(String(choice._id)), { statusCode: 409 });
});
