const mongoose = require("mongoose");
const { Schema } = mongoose;
const { TRANSACTION_STATUSES } = require("../Domain/commerceContracts");

const transactionSchema = new Schema({
  order: {
    type: Schema.Types.ObjectId,
    ref: "Order",
    unique: true,
    required: true,
  },
  user: { type: Schema.Types.ObjectId, ref: "Customer", required: true },
  currency: String,
  amountMinor: Number,
  disputedAt: Date,
  transactionAmount: { type: Number, required: true },
  transactionStatus: {
    type: String,
    enum: [...TRANSACTION_STATUSES],
    default: "PENDING",
  },
  paymentGateway: { type: String, required: true },
  transactionId: { type: String, unique: true, required: true },
  createdAt: { type: Date, default: Date.now },
});

const Transaction = mongoose.model("Transaction", transactionSchema);
module.exports = Transaction;
