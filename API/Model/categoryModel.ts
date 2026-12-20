import { categoryFields } from "../Utilities/catalogFields";
import mongoose = require("mongoose");
const { Schema } = mongoose;

const categorySchema = new Schema(
  {
    ...categoryFields,
  },
  { timestamps: true }
);

categorySchema.index({ type: 1, name: 1, _id: 1 });

export = mongoose.model("Category", categorySchema);
