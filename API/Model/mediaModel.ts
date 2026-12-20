import mongoose = require("mongoose");
const { Schema } = mongoose;

const mediaSchema = new Schema(
  {
    fileName: {
      type: String,
    },
    filePath: {
      type: String,
    },
    fileType: {
      type: String,
    },
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
    },
  },
  { timestamps: true }
);

mediaSchema.index({ company: 1 });
export = mongoose.model("Media", mediaSchema);
