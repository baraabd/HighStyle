import mongoose = require("mongoose");
import { accountFields } from "../Services/accountFields";
const { Schema } = mongoose;

const passkey = new Schema({
  id: { type: String, required: true },
  handle: { type: String, required: true },
  publicKey: { type: String, required: true },
  counter: { type: Number, min: 0, required: true },
}, { _id: false });

const customerSchema = new Schema({
  ...accountFields,
  passkey: { type: passkey, select: false },
  firstname: { type: String, required: true },
  lastname: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  authVersion: { type: Number, default: 0, min: 0 },
  resetPasswordToken: { type: String }, // Token for password reset
  resetPasswordExpire: { type: Date }, // Expiration time for the token
});

customerSchema.index({ "passkey.id": 1 }, { unique: true, sparse: true });

export = mongoose.model("Customer", customerSchema);
