import { purchaseFields } from "./purchaseFields";
import { Schema } from "mongoose";
import { PRODUCT_STATUSES } from "../Domain/commerceContracts";

const company = { type: Schema.Types.ObjectId, ref: "Company", required: true } as const;

export const categoryFields = {
  name: { type: String, required: true, trim: true },
  description: { type: String, trim: true },
  type: { type: String, enum: ["Physical", "Digital"], required: true },
  image: { type: String },
  company,
} as const;

// Reuse only the field declarations. Each catalog retains its own model and publication default.
export function productFields(status: typeof PRODUCT_STATUSES[number]) {
  return {
    ...purchaseFields,
    title: { type: String, required: true },
    description: { type: String },
    category: { type: Schema.Types.ObjectId, ref: "Category" },
    subcategory: { type: Schema.Types.ObjectId, ref: "SubCategory" },
    SKU: { type: String, required: true, unique: true },
    price: { type: Number, required: true, min: 0, max: 1_000_000, validate: Number.isFinite },
    discount: { type: Number, default: 0, min: 0, max: 100, validate: Number.isFinite },
    tags: { type: [String] },
    metaTitle: { type: String },
    metaDescription: { type: String },
    status: { type: String, enum: PRODUCT_STATUSES, default: status },
    images: {
      type: [String],
      validate: { validator: (images: string[]) => images.length <= 5, message: "Exceeds the limit of 5 images" },
    },
    company,
  } as const;
}
