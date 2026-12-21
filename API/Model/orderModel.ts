import mongoose = require("mongoose");
import { purchaseFields } from "../Utilities/purchaseFields";
const { Schema } = mongoose;
import { PRODUCT_TYPES, INVENTORY_STATUSES, PAYMENT_STATUSES, ORDER_STATUSES } from "../Domain/commerceContracts";

// The return and its replacement share one identity. Supplier RMAs keep their
// separate authorization and refund workflow in ReturnRequest.
const exchangeReturn = new Schema({
  originalOrder: { type: Schema.Types.ObjectId, ref: "Order", immutable: true, required: true },
  lineIndex: { type: Number, min: 0, validate: Number.isSafeInteger, immutable: true, required: true },
  deadline: { type: Date, immutable: true, required: true },
  unused: { type: Boolean, immutable: true, required: true },
  tags: { type: Boolean, immutable: true, required: true },
  packaging: { type: Boolean, immutable: true, required: true },
  status: { type: String, enum: ["REQUESTED", "RECEIVED"], required: true, default: "REQUESTED" },
  receivedAt: Date,
  receivedBy: { type: Schema.Types.ObjectId, ref: "User" },
}, { _id: false, strict: "throw" });

// One bounded return per purchased line. Embedding the approval on the order
// serializes it with disputes and the cumulative Stripe payment ledger.
const cjReturnSchema = new Schema({
  lineIndex: { type: Number, min: 0, max: 99, required: true, immutable: true, validate: Number.isSafeInteger },
  quantity: { type: Number, min: 1, required: true, immutable: true, validate: Number.isSafeInteger },
  reason: { type: String, enum: ["SIZE", "CHANGE", "DEFECT", "WRONG"], required: true, immutable: true },
  note: { type: String, maxlength: 1000, immutable: true },
  evidence: { type: [String], validate: (links: string[]) => links.length <= 3, immutable: true },
  refundMinor: { type: Number, min: 1, required: true, immutable: true, validate: Number.isSafeInteger },
  status: { type: String, enum: ["REQUESTED", "REJECTED", "REFUND_PENDING", "REFUNDED"], required: true },
  reviewNote: { type: String, maxlength: 1000 },
  reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
  reviewedAt: Date,
  refundId: String,
  refundedAt: Date,
  createdAt: { type: Date, default: Date.now, immutable: true, required: true },
}, { strict: "throw" });

const cjCompany = { type: Schema.Types.ObjectId, ref: "Company", immutable: true } as const;
const orderSchema = new Schema(
  {
    exchange: { type: exchangeReturn, default: undefined },
    cjCompanyId: cjCompany,
    cjReturns: { type: [cjReturnSchema], select: false, default: undefined },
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
    invoiceIssuer: { name: String, address: String, taxId: String },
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
    shippedAt: Date,
    deliveredAt: Date,
    canceledAt: Date,
    deliveryRevision: { type: Number, min: 0, default: 0, validate: Number.isSafeInteger },
    deliveryWindows: {
      type: [new Schema({
        key: { type: String, required: true },
        start: { type: Date, required: true },
        end: { type: Date, required: true },
      }, { _id: false })],
      default: undefined,
    },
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
        ...purchaseFields,
        cjCompanyId: cjCompany,
        cjVid: { type: String, immutable: true },
        cjCountryCode: { type: String, immutable: true },
        hasManual: Boolean,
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

orderSchema.index({ "cjReturns._id": 1 }, { sparse: true, unique: true });
orderSchema.index({ cjCompanyId: 1, "cjReturns.createdAt": -1 }, {
  partialFilterExpression: { "cjReturns._id": { $exists: true } },
});
orderSchema.index({ cancellationRetryAt: 1 }, { sparse: true });
orderSchema.index({ inventoryStatus: 1, reservationCheckAfter: 1 });
orderSchema.index({ "exchange.originalOrder": 1, "exchange.lineIndex": 1 }, {
  unique: true, partialFilterExpression: { "exchange.originalOrder": { $exists: true } },
});

orderSchema.index({ dispatchStatus: 1, dispatchAfter: 1 });
orderSchema.index({ dispatchStatus: 1, trackingAfter: 1 });
orderSchema.index({ customer: 1, createdAt: -1 });
orderSchema.index({ "products.productId": 1, inventoryCommittedAt: -1 }, {
  partialFilterExpression: { paymentLive: true, paymentStatus: "PAID", orderStatus: "COMPLETED" },
});
orderSchema.index({ createdAt: -1, _id: -1 }, { partialFilterExpression: { bgOrderId: { $exists: true } } });

const Order = mongoose.model("Order", orderSchema);
export = Order;
