"use strict";
const mongoose = require("mongoose");
const { Schema } = mongoose;

/** 90-day operational retention, no IP, user agent, email, address or cookies. */
const journeySchema = new Schema({
  customer: { type: Schema.Types.ObjectId, ref: "Customer", required: true },
  stage: { type: String, enum: ["PRODUCT_VIEW", "CART_REVIEW", "ADDRESS_STARTED", "ADDRESS_READY", "PAYMENT_REVIEW"], required: true },
  day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  createdAt: { type: Date, default: Date.now, required: true },
  expiresAt: { type: Date, default: () => new Date(Date.now() + 90 * 24 * 60 * 60 * 1000), required: true }
});
journeySchema.index({ customer: 1, stage: 1, day: 1 }, { unique: true });
journeySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
journeySchema.index({ createdAt: 1, stage: 1 });
module.exports = mongoose.models.CheckoutJourney || mongoose.model("CheckoutJourney", journeySchema);
