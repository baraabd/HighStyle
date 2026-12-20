import mongoose = require("mongoose");
const { Schema } = mongoose;

const replenishmentSchema = new Schema({
  customer: { type: Schema.Types.ObjectId, ref: "Customer", required: true },
  orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true },
  lineId: { type: Schema.Types.ObjectId, required: true },
  productId: { type: Schema.Types.ObjectId, ref: "PhysicalProduct", required: true },
  title: { type: String, required: true },
  size: { type: String, default: "" },
  color: { type: String, default: "" },
  quantity: { type: Number, required: true, min: 1, max: 99, validate: Number.isSafeInteger },
  intervalDays: { type: Number, required: true, enum: [14, 30, 60, 90] },
  nextAt: { type: Date, required: true },
  status: { type: String, enum: ["ACTIVE", "CANCELLED"], default: "ACTIVE" },
  lastResult: { type: String, enum: ["IN_CART", "UNAVAILABLE"] },
}, { timestamps: true, optimisticConcurrency: true });

// A new order of the same variant must not start a second automatic cycle.
replenishmentSchema.index({ customer: 1, productId: 1, size: 1, color: 1 }, {
  unique: true, partialFilterExpression: { status: "ACTIVE" },
});
replenishmentSchema.index({ status: 1, nextAt: 1, _id: 1 });
replenishmentSchema.index({ customer: 1, status: 1, nextAt: 1 });

export = mongoose.model("Replenishment", replenishmentSchema);
