import test from "node:test";
import assert from "node:assert/strict";
import { Types } from "mongoose";
import Review = require("../Model/reviewModel");
import Order = require("../Model/orderModel");
import Product = require("../Model/physicalProductModel");
import { buyerFeedback, sampleLimit, validFeedback } from "../shared/buyerFeedback.js";
import { publishedFeedback } from "../Routes/buyerInsights";
import { disposableDatabase } from "./helpers/database";

test("buyer summary counts explicit bilingual phrases once and avoids inferring ambiguous fit", () => {
  const result = buyerFeedback([
    { rating: 5, comment: "True to size. Comfortable, very comfortable.", size: "M" },
    { rating: 4, comment: "المقاس مطابق، جودة ممتازة", size: "M" },
    { rating: 2, comment: "Runs small. Poor quality.", size: "M" },
    { rating: 2, comment: "Not true to size. غير مريح", size: "L" },
    { rating: 3, comment: "Runs small or runs large", size: "S" },
  ]);
  assert.equal(result.stars, 16);
  assert.deepEqual(result.signals, {
    quality: 1, comfort: 1, poorQuality: 1, uncomfortable: 1, small: 1, large: 0, trueFit: 2,
  });
  assert.deepEqual(result.trueSizes, [{ size: "M", votes: 2, total: 3 }]);
  assert.ok(validFeedback(result));
  assert.equal(validFeedback({ ...result, count: sampleLimit + 1 }), false);
  assert.equal(validFeedback({ ...result, trueSizes: [{ size: "M", votes: 8, total: 3 }] }), false);
  assert.equal(validFeedback(buyerFeedback([{ rating: 3, comment: "Okay" }])), false);
});

test("buyer summary rejects malformed product ids before a database read", async () => {
  await assert.rejects(publishedFeedback("invalid"), { statusCode: 400 });
});

test("buyer summary requires a committed purchase of the same published item before reviewing", {
  skip: process.env.RUN_DB_TESTS !== "true",
}, async t => {
  t.after(await disposableDatabase());
  const product = await Product.create({ title: "Test", SKU: "FEEDBACK", company: new Types.ObjectId(), price: 42, stockQuantity: 4 });
  const productId = product._id;
  const buyers = Array.from({ length: 5 }, () => new Types.ObjectId());
  for (const [index, customer] of buyers.entries()) {
    await Order.create({
      customer, inventoryStatus: "COMMITTED", paymentStatus: index === 1 ? "REFUNDED" : "PAID",
      products: [{ productId: index === 3 ? new Types.ObjectId() : productId, size: "S" }],
      inventoryCommittedAt: new Date(Date.now() + (index === 4 ? 60_000 : -60_000)),
    });
    await Review.create({ userId: customer, productId, rating: 4, comment: "True to size" });
  }
  const id = String(productId);
  const summary = await publishedFeedback(id);
  assert.equal(summary?.count, 3);
  assert.deepEqual(summary?.trueSizes, [{ size: "S", votes: 3, total: 3 }]);
  await Product.updateOne({ _id: productId }, { $set: { status: "Unavailable" } });
  assert.equal(await publishedFeedback(id), null);
});
