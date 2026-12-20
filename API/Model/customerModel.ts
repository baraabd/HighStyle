import mongoose = require("mongoose");
const { Schema } = mongoose;

const customerSchema = new Schema({
  firstname: { type: String, required: true },
  lastname: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  authVersion: { type: Number, default: 0, min: 0 },
  isGuest: { type: Boolean, default: false },
  guestEmail: String,
  abandonedAt: { type: Date, expires: 0 },
  claimDigest: { type: String, unique: true, sparse: true, select: false },
  claimOrder: { type: Schema.Types.ObjectId, ref: "Order" },
  claimExpiresAt: Date,
  claimRequestedAt: Date,
  walletAvailableMinor: { type: Number, min: 0, default: 0, validate: Number.isSafeInteger, select: false },
  walletHeldMinor: { type: Number, min: 0, default: 0, validate: Number.isSafeInteger, select: false },
  resetPasswordToken: { type: String }, // Token for password reset
  resetPasswordExpire: { type: Date }, // Expiration time for the token
});

export = mongoose.model("Customer", customerSchema);
