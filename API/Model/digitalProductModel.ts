import mongoose = require("mongoose");
const { Schema } = mongoose;
import { productFields } from "../Utilities/catalogFields";
import { LICENSE_TYPES } from "../Domain/commerceContracts";

const digitalProductSchema = new Schema(
  {
    ...productFields("Unavailable"),
    licenseType: {
      type: String,
      enum: [...LICENSE_TYPES],
      required: true,
    },
    fileFormat: { type: String, required: true },
    fileSize: { type: String, required: true },
    version: { type: String, default: "0.0.0" },
    compatibility: { type: [String] },
  },
  { timestamps: true, optimisticConcurrency: true }
);

const DigitalProduct = mongoose.model("DigitalProduct", digitalProductSchema);
export = DigitalProduct;
