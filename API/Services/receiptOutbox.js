"use strict";
const { createHash, randomUUID } = require("node:crypto");
const ReceiptOutbox = require("../Model/receiptOutboxModel");
const Order = require("../Model/orderModel");
const Customer = require("../Model/customerModel");
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));

const milestones = {
  LABEL_CREATED: ["Shipping label created", "أُصدرت بوليصة الشحن"],
  PICKED_UP: ["Collected by the carrier", "استلم الناقل الشحنة"],
  IN_TRANSIT: ["In transit", "الشحنة في الطريق"],
  CUSTOMS_CLEARANCE: ["In customs clearance", "الشحنة قيد التخليص الجمركي"],
  OUT_FOR_DELIVERY: ["Out for delivery", "خرجت الشحنة للتسليم"],
  DELIVERED: ["Parcel delivered", "سُلّمت الشحنة"],
  EXCEPTION: ["Check the carrier update", "راجع تحديث شركة الشحن"],
};

function receiptContent(order, task) {
  const arabic = /^https?:\/\/[^/]+\/ar\//i.test(order.checkoutSuccessUrl || "");
  const header = `<div lang="${arabic ? "ar" : "en"}" dir="${arabic ? "rtl" : "ltr"}">`;
  const reference = `<p>${arabic ? "رقم الطلب" : "Order"} <bdi dir="ltr">${escapeHtml(order._id)}</bdi></p>`;
  if (task.trackingStatus) {
    if (!Object.hasOwn(milestones, task.trackingStatus)) throw new Error("Invalid tracking status");
    const { trackingUrl } = require("../Gulf-build/shipping/link");
    const url = trackingUrl(task.carrier, task.trackingNumber);
    const heading = milestones[task.trackingStatus][arabic ? 1 : 0];
    const tracking = `${task.carrier} · ${task.trackingNumber}`;
    return {
      messageId: `<highstyle-tracking-${createHash("sha256").update(task._id).digest("hex")}@receipts.highstyle.invalid>`,
      subject: `HighStyle · ${heading}`,
      html: `${header}<h1>${heading}</h1>${reference}<a dir="ltr" href="${escapeHtml(url)}">${escapeHtml(tracking)}</a></div>`,
      text: `${heading}\n${order._id}\n${tracking}\n${url}`,
    };
  }
  const formatter = new Intl.NumberFormat(arabic ? "ar" : "en", {
    style: "currency", currency: order.currency || "USD", currencyDisplay: "code",
  });
  const amount = formatter.format(order.amountMinor / 10 ** formatter.resolvedOptions().maximumFractionDigits);
  const rows = order.products.map(item => `<tr><td>${escapeHtml(item.title)}</td><td>${escapeHtml(item.quantity)}</td></tr>`).join("");
  const heading = arabic ? "تم استلام الدفعة" : "Payment received";
  return {
    messageId: `<highstyle-order-${order._id}@receipts.highstyle.invalid>`,
    subject: arabic ? "HighStyle · تأكيد الدفع" : "HighStyle payment confirmation",
    html: `${header}<h1>${heading}</h1>${reference}<table>${rows}</table><p>${amount}</p></div>`,
    text: `${heading}\n${order._id}\n${amount}`,
  };
}

async function dispatchReceipts(transporter, limit = 5) {
  if (!transporter) return 0;
  let sent = 0;
  for (let i = 0; i < limit; i++) {
    const now = new Date();
    const claimId = randomUUID();
    const task = await ReceiptOutbox.findOneAndUpdate({ attempts: { $lt: 10 }, $or: [
      { status: "pending", nextAttemptAt: { $lte: now } }, { status: "processing", leaseUntil: { $lte: now } },
    ] }, { $set: { status: "processing", claimId, leaseUntil: new Date(Date.now() + 300000) }, $inc: { attempts: 1 } }, { returnDocument: "after", sort: { createdAt: 1 } });
    if (!task) break;
    try {
      const order = await Order.findById(task.order).lean();
      const customer = order && await Customer.findById(order.customer).lean();
      if (!customer?.email) throw Object.assign(new Error("Recipient unavailable"), { code: "RECIPIENT_UNAVAILABLE" });
      await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.USER_EMAIL, to: customer.email, ...receiptContent(order, task),
      });
      await ReceiptOutbox.updateOne({ _id: task._id, claimId }, { $set: { status: "sent", leaseUntil: null, lastError: null } });
      sent++;
    } catch (error) {
      await ReceiptOutbox.updateOne({ _id: task._id, claimId }, { $set: {
        status: task.attempts >= 10 ? "failed" : "pending", leaseUntil: null,
        nextAttemptAt: new Date(Date.now() + Math.min(3600000, 1000 * 2 ** task.attempts)), lastError: String(error.code || "SEND_FAILED"),
      } });
    }
  }
  return sent;
}
module.exports = { dispatchReceipts, escapeHtml, receiptContent };
