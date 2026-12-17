"use strict";
const mongoose = require("mongoose");
const schema = new mongoose.Schema({
  company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true },
  source: { type: String, enum: ["REST", "CSV", "XML"], required: true },
  status: { type: String, enum: ["RUNNING", "SUCCEEDED", "FAILED"], required: true },
  activeKey: { type: String, sparse: true, unique: true },
  leaseUntil: Date,
  count: { type: Number, min: 0, default: 0 },
  errorCode: String,
}, { timestamps: true, strict: "throw" });
schema.index({ company: 1, status: 1, createdAt: -1 });
module.exports = mongoose.model("SyncRun", schema);
