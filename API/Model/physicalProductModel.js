const mongoose = require("mongoose");
const { Schema } = mongoose;
const { PRODUCT_STATUSES } = require("../Domain/commerceContracts");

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
    title: { type: String, required: true },
    description: { type: String },
    category: { type: Schema.Types.ObjectId, ref: "Category" },
    subcategory: { type: Schema.Types.ObjectId, ref: "Subcategory" },
    SKU: { type: String, required: true, unique: true },
    price: { type: Number, required: true, min: 0, max: 1000000, validate: Number.isFinite },
    discount: { type: Number, default: 0, min: 0, max: 100, validate: Number.isFinite },
    // On-hand stock includes units held by an unfinished checkout.
    stockQuantity: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    reservedQuantity: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
    metaTitle: { type: String },
    metaDescription: { type: String },
    colors: { type: [String] },
    sizes: {
      type: [String],
      default: [],
    },
    tags: { type: [String] },
    status: {
      type: String,
      enum: [...PRODUCT_STATUSES],
      default: "Available",
    },
    images: {
      type: [String],
      validate: {
        validator: (v) => v.length <= 5,
        message: "Exceeds the limit of 5 images",
      },
    },
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
    },
  },
  { timestamps: true, optimisticConcurrency: true }
);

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

module.exports = PhysicalProduct;
