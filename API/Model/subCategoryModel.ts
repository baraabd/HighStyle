import { categoryFields } from "../Utilities/catalogFields";
import mongoose = require("mongoose");
const { Schema } = mongoose;

const subCategorySchema = new Schema(
  {
    ...categoryFields,
    category_id: { type: Schema.Types.ObjectId, ref: "Category", required: true },
  },
  { timestamps: true }
);

subCategorySchema.index({ category_id: 1 });
export = mongoose.model("SubCategory", subCategorySchema);
