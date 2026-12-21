import mongoose = require("mongoose");
const { Schema } = mongoose;
import { CJ_COUNTRIES, CJ_MARKUP_LIMIT } from "../shared/cjCatalog.js";
import { productFields } from "../Utilities/catalogFields";

const physicalProductSchema = new Schema(
  {
    cjPid: String,
    cjVid: String,
    cjSku: String,
    cjCountryCode: { type: String, enum: CJ_COUNTRIES },
    cjCostCents: { type: Number, min: 1, validate: Number.isSafeInteger },
    cjMarkupBps: { type: Number, min: 0, max: CJ_MARKUP_LIMIT, validate: Number.isSafeInteger },
    cjVariantKey: String,
    cjSyncedAt: Date,
    cjRefreshRetryAt: Date,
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
    deliveryDays: { type: Number, min: 0, max: 365, validate: (days: number | null) => days === null || Number.isInteger(days) },
    rainproof: Boolean,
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

const cjIndex = { partialFilterExpression: { cjVid: { $exists: true } } };
physicalProductSchema.index({ company: 1, cjVid: 1, cjCountryCode: 1 }, { ...cjIndex, unique: true });
physicalProductSchema.index({ company: 1, cjPid: 1, cjCountryCode: 1 }, cjIndex);
physicalProductSchema.index({ company: 1, cjSyncedAt: 1, cjPid: 1 }, cjIndex);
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
