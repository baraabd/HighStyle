// models/ComingSoon.js
import mongoose = require("mongoose");

const ComingSoonSchema = new mongoose.Schema({
  email: {
    type: String,
    required: true,
    unique: true, // Ensure no duplicate emails
    trim: true,
    lowercase: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

export = mongoose.model("ComingSoon", ComingSoonSchema);
