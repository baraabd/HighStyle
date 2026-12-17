"use strict";
const mongoose = require("mongoose");
const { Schema } = mongoose;

const minor = { type: Number, min: 0, validate: Number.isSafeInteger };
const confirmed = { type: Boolean, required: true, validate: value => value === true };
const schema = new Schema({
  order: { type: Schema.Types.ObjectId, ref: "Order", required: true, unique: true, immutable: true },
  reason: { type: String, enum: ["SIZE", "CHANGE", "DEFECT", "WRONG"], required: true },
  quantity: { type: Number, min: 1, validate: Number.isSafeInteger, required: true },
  unused: confirmed,
  tags: confirmed,
  packaging: confirmed,
  note: { type: String, maxlength: 1000 },
  evidence: { type: [String], validate: links => links.length <= 3 },
  deadline: { type: Date, required: true, immutable: true },
  status: {
    type: String, required: true, default: "REQUESTED",
    enum: ["REQUESTED", "APPROVED", "SHIPPED", "VERIFIED", "RECEIVED", "REJECTED", "REFUND_PENDING", "REFUNDED"],
  },
  rma: { type: String, maxlength: 120 },
  address: { type: String, maxlength: 1000 },
  labelUrl: { type: String, maxlength: 2048 },
  reviewNote: { type: String, maxlength: 1000 },
  deductionMinor: minor,
  refundMinor: minor,
  carrier: { type: String, enum: ["DHL", "FEDEX", "UPS"] },
  trackingNumber: String,
  approvedAt: Date,
  shippedAt: Date,
  verifiedAt: Date,
  receivedAt: Date,
  inspectedAt: Date,
  refundId: { type: String, unique: true, sparse: true },
  refundSucceededAt: Date,
  refundedAt: Date,
}, { timestamps: true, strict: "throw" });

schema.index({ status: 1, updatedAt: 1 });
schema.index({ carrier: 1, trackingNumber: 1 }, {
  unique: true, partialFilterExpression: { trackingNumber: { $type: "string" } },
});
module.exports = mongoose.model("ReturnRequest", schema);
