import mongoose = require("mongoose");
const { Schema } = mongoose;
import { PRODUCT_TYPES, INVENTORY_STATUSES, PAYMENT_STATUSES, ORDER_STATUSES } from "../Domain/commerceContracts";

const orderSchema = new Schema(
  {
    bgOrderId: { type: Number, unique: true, sparse: true },
    externalOrderId: { type: Number, unique: true, sparse: true },
    bgProductId: Number,
    bgVariationId: Number,
    bgVendorId: Number,
    bgHsCode: String,
    bgInvoice: String,
    bgCostCents: Number,
    bgShippingCents: Number,
    bgMethodId: String,
    bgReturnable: Boolean,
    recipientFirst: String,
    recipientLast: String,
    phone: String,
    shortAddress: String,
    carrier: String,
    shippingMinor: Number,
    dutyMinor: Number,
    taxMinor: Number,
    deliveryTerms: String,
    ownLabel: Boolean,
    labelStatus: String,
    labelTrackingNumber: String,
    trackingAfter: Date,
    trackingClaim: String,
    trackingError: String,
    dispatchStatus: { type: String, enum: ["PENDING", "SENDING", "RETRY", "SENT", "REVIEW"] },
    dispatchAttempts: Number,
    dispatchAfter: Date,
    dispatchClaim: String,
    dispatchError: String,
    dispatchLog: { type: [String], default: undefined },
    deliveredAt: Date,
    supplierStatus: String,
    disputedAt: Date,
    authorizedAt: Date,
    authorizedIntent: String,
    checkoutLive: Boolean,
    tapRetryAt: Date,
    tapAttempts: Number,
    paymentLive: { type: Boolean, default: false },
    paymentMethod: { type: String, enum: ["TAMARA", "TABBY"] },
    paymentProvider: { type: String, enum: ["STRIPE", "TAP"] },
    cart: { type: Schema.Types.ObjectId, ref: "Cart", required: false },
    customer: { type: Schema.Types.ObjectId, ref: "Customer", required: false },
    products: [
      {
        productType: {
          type: String,
          enum: [...PRODUCT_TYPES],
          required: false,
        },
        productId: {
          type: Schema.Types.ObjectId,
          required: false,
        },
        quantity: { type: Number, default: 1 },
        title: { type: String },
        unitAmountMinor: { type: Number },
        totalAmountMinor: { type: Number },
        color: { type: String },
        size: { type: String },
      },
    ],
    finalTotal: { type: Number, required: false },
    amountMinor: { type: Number, min: 0 },
    currency: { type: String, default: "usd" },
    walletMinor: { type: Number, min: 0, default: 0 },
    walletStatus: { type: String, enum: ["HELD", "CAPTURED", "RELEASED", "REFUNDED"] },
    editUntil: Date,
    parentOrder: { type: Schema.Types.ObjectId, ref: "Order" },
    cancellationRequestedAt: Date,
    cancellationRefundId: String,
    cancellationRetryAt: Date,
    cartVersion: { type: Number },
    checkoutKey: { type: String, unique: true, sparse: true },
    checkoutRequestKey: { type: String },
    activeCartKey: { type: String, unique: true, sparse: true },
    checkoutSessionId: { type: String, unique: true, sparse: true },
    checkoutUrl: { type: String },
    checkoutEmail: { type: String },
    checkoutSuccessUrl: { type: String },
    checkoutCancelUrl: { type: String },
    checkoutExpiresAt: { type: Date },
    checkoutCreateStartedAt: { type: Date },
    inventoryStatus: { type: String, enum: [...INVENTORY_STATUSES], default: "UNRESERVED" },
    inventoryReservedAt: { type: Date },
    inventoryCommittedAt: { type: Date },
    inventoryReleasedAt: { type: Date },
    inventoryReleaseReason: { type: String },
    reservationExpiresAt: { type: Date },
    reservationCheckedAt: { type: Date },
    reservationCheckAfter: { type: Date },
    reservationError: { type: String },
    paymentIntentId: { type: String, sparse: true, index: true },
    refundedAmountMinor: { type: Number, default: 0 },
    paymentStatus: {
      type: String,
      enum: [...PAYMENT_STATUSES],
      default: "PENDING",
    },
    orderStatus: {
      type: String,
      enum: [...ORDER_STATUSES],
      default: "PENDING",
    },
    shippingAddress: {
      unit: String,
      street: { type: String, required: false },
      city: { type: String, required: false },
      state: { type: String, required: false },
      postalCode: { type: String, required: false },
      country: { type: String, required: false },
    },
    trackingNumber: { type: String },
    transaction: { type: Schema.Types.ObjectId, ref: "Transaction" },
    couponApplied: { type: Boolean, default: false },
    appliedCouponCode: { type: String },
  },
  { timestamps: true }
);

orderSchema.index({ cancellationRetryAt: 1 }, { sparse: true });
orderSchema.index({ inventoryStatus: 1, reservationCheckAfter: 1 });

orderSchema.index({ dispatchStatus: 1, dispatchAfter: 1 });
orderSchema.index({ dispatchStatus: 1, trackingAfter: 1 });
orderSchema.index({ customer: 1, createdAt: -1 });
orderSchema.index({ "products.productId": 1, inventoryCommittedAt: -1 }, {
  partialFilterExpression: { paymentLive: true, paymentStatus: "PAID", orderStatus: "COMPLETED" },
});
orderSchema.index({ createdAt: -1, _id: -1 }, { partialFilterExpression: { bgOrderId: { $exists: true } } });

const Order = mongoose.model("Order", orderSchema);
export = Order;
