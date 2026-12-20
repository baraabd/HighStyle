import mongoose = require("mongoose");
const { Schema } = mongoose;
import { productFields } from "../Utilities/catalogFields";

const physicalProductSchema = new Schema(
  {
    bgProductId: Number,
    bgVariationId: Number,
    bgVendorId: Number,
    bgEan: String,
    bgHsCode: String,
    bgCostCents: { type: Number, min: 1, validate: Number.isSafeInteger },
    bgReturnable: Boolean,
    bgSyncAt: Date,
    bgRunId: { type: Schema.Types.ObjectId, ref: "SyncRun" },
    bgSold: { type: Number, min: 0, validate: Number.isSafeInteger },
    ...productFields("Available"),
    pageCopy: {
      type: new Schema({
        titleAr: { type: String, maxlength: 160, default: "" },
        titleEn: { type: String, maxlength: 160, default: "" },
        storyAr: { type: String, maxlength: 4000, default: "" },
        storyEn: { type: String, maxlength: 4000, default: "" },
      }, { _id: false }),
      default: undefined,
    },
    // On-hand stock includes units held by an unfinished checkout.
    stockQuantity: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    reservedQuantity: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
    colors: { type: [String] },
    sizes: {
      type: [String],
      default: [],
    },
  },
  { timestamps: true, optimisticConcurrency: true }
);

physicalProductSchema.index({ company: 1, category: 1, status: 1, _id: 1 });
physicalProductSchema.index({ company: 1, bgRunId: 1, status: 1, _id: 1 });
physicalProductSchema.index({ bgProductId: 1, bgVariationId: 1 }, {
  unique: true, partialFilterExpression: { bgProductId: { $exists: true } },
});
physicalProductSchema.pre("validate", function () {
  if (this.reservedQuantity > this.stockQuantity) {
    this.invalidate("stockQuantity", "Stock cannot be lower than the quantity reserved by checkouts");
  }
});

const PhysicalProduct = mongoose.model(
  "PhysicalProduct",
  physicalProductSchema
);

export = PhysicalProduct;
