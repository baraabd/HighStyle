"use strict";
const mongoose = require("mongoose");
const { Schema } = mongoose;

const shipmentSchema = new Schema({
  order: { type: Schema.Types.ObjectId, ref: "Order", required: true },
  carrier: { type: String, enum: ["DHL", "FEDEX", "UPS"], required: true },
  trackingNumber: { type: String, required: true, match: /^[A-Z0-9-]{5,48}$/ },
  trackingUrl: { type: String, required: true },
  quantity: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  status: {
    type: String, required: true,
    enum: ["LABEL_CREATED", "PICKED_UP", "IN_TRANSIT", "CUSTOMS_CLEARANCE", "OUT_FOR_DELIVERY", "DELIVERED", "EXCEPTION"],
  },
  labelCreatedAt: Date,
  pickedUpAt: Date,
  inTransitAt: Date,
  customsClearanceAt: Date,
  outForDeliveryAt: Date,
  deliveredAt: Date,
  exceptionAt: Date,
  observation: { type: Number, default: 1, min: 1 },
}, { timestamps: true, optimisticConcurrency: true });

shipmentSchema.index({ order: 1, carrier: 1, trackingNumber: 1 }, { unique: true });
module.exports = mongoose.model("Shipment", shipmentSchema);
