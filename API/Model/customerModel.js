const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const customerSchema = new Schema({
  firstname: { type: String, required: true },
  lastname: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  authVersion: { type: Number, default: 0, min: 0 },
  journeyAnalyticsConsent: { type: Boolean, default: false },
  cartReminderConsent: { type: Boolean, default: false },
  consentUpdatedAt: { type: Date },
  cartReminderLastSentAt: { type: Date },
  cartReminderClaimedAt: { type: Date },
  resetPasswordToken: { type: String }, // Token for password reset
  resetPasswordExpire: { type: Date }, // Expiration time for the token
});

customerSchema.index({ cartReminderConsent: 1, cartReminderLastSentAt: 1 });

module.exports = mongoose.model("Customer", customerSchema);
