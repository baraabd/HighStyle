import mongoose = require("mongoose");
import { storedCarriers, shipmentStages, trackingPattern } from "../Domain/shipment";
const { Schema } = mongoose;

const shipmentSchema = new Schema({
  order: { type: Schema.Types.ObjectId, ref: "Order", required: true },
  carrier: { type: String, enum: storedCarriers, required: true },
  trackingNumber: { type: String, required: true, match: trackingPattern },
  trackingUrl: { type: String, required: true },
  quantity: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  status: {
    type: String, required: true,
    enum: shipmentStages,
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
export = mongoose.model("Shipment", shipmentSchema);
