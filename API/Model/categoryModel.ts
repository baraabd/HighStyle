import { categoryFields } from "../Utilities/catalogFields";
import mongoose = require("mongoose");
const { Schema } = mongoose;

const categorySchema = new Schema(
  {
    ...categoryFields,
  },
  { timestamps: true }
);

export = mongoose.model("Category", categorySchema);
