import mongoose = require("mongoose");
import { PRODUCT_TYPES } from "../Domain/commerceContracts";
const { Schema } = mongoose;

const lineSchema = new Schema({
  ProductID: { type: Schema.Types.ObjectId },
  productType: { type: String, enum: PRODUCT_TYPES },
  cjCountryCode: { type: String, match: /^[A-Z]{2}$/ },
  categoryId: { type: Schema.Types.ObjectId, ref: "Category" },
  title: { type: String, required: true },
  price: { type: Number, required: true },
  quantity: { type: Number, required: true },
  color: { type: String },
  size: { type: String },
  totalAmount: { type: Number, required: true },
  image: { type: String },
});

const cartSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "Customer", required: true, unique: true },
    guestExpiresAt: { type: Date, expires: 0 },
    products: [lineSchema],
    // Both lists share the version guard. Moving a line is one document write.
    savedProducts: [lineSchema],
    totalAmount: { type: Number, required: true },
    // A transaction writes this field to serialize checkout snapshots with cart edits.
    checkoutRevision: { type: Number, default: 0 },
  },
  { timestamps: true, optimisticConcurrency: true }
);

const Cart = mongoose.model("Cart", cartSchema);

export = Cart;
