const mongoose = require("mongoose");
const { Schema } = mongoose;
const { PRODUCT_STATUSES, LICENSE_TYPES } = require("../Domain/commerceContracts");

const digitalProductSchema = new Schema(
  {
    title: { type: String, required: true },
    description: { type: String },
    category: { type: Schema.Types.ObjectId, ref: "Category" },
    subcategory: { type: Schema.Types.ObjectId, ref: "Subcategory" },
    SKU: { type: String, required: true, unique: true },
    price: { type: Number, required: true, min: 0, max: 1000000, validate: Number.isFinite },
    discount: { type: Number, default: 0, min: 0, max: 100, validate: Number.isFinite },
    licenseType: {
      type: String,
      enum: [...LICENSE_TYPES],
      required: true,
    },
    fileFormat: { type: String, required: true },
    fileSize: { type: String, required: true },
    version: { type: String, default: "0.0.0" },
    compatibility: { type: [String] },
    tags: { type: [String] },
    metaTitle: { type: String },
    metaDescription: { type: String },
    status: {
      type: String,
      enum: [...PRODUCT_STATUSES],
      default: "Unavailable",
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

const DigitalProduct = mongoose.model("DigitalProduct", digitalProductSchema);
module.exports = DigitalProduct;
