import mongoose = require("mongoose");
const { Schema } = mongoose;

const permissionSchema = new Schema(
  {
    module: {
      type: String,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
    },
  },
  { timestamps: true }
);

export = mongoose.model("Permission", permissionSchema);
