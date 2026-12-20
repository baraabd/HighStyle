import { trackingUrl } from "../Gulf/shipping/link";
import { scaleFor, carrier } from "../Gulf/pricing";
import { createHash, randomUUID } from "node:crypto";
import ReceiptOutbox = require("../Model/receiptOutboxModel");
import Order = require("../Model/orderModel");
import Customer = require("../Model/customerModel");
import { cardAmountMinor } from "./wallet";
const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, char => entities[char]);

const milestones = {
  LABEL_CREATED: ["Shipping label created", "أُصدرت بوليصة الشحن"],
  PICKED_UP: ["Collected by the carrier", "استلم الناقل الشحنة"],
  IN_TRANSIT: ["In transit", "الشحنة في الطريق"],
  CUSTOMS_CLEARANCE: ["In customs clearance", "الشحنة قيد التخليص الجمركي"],
  OUT_FOR_DELIVERY: ["Out for delivery", "خرجت الشحنة للتسليم"],
  DELIVERED: ["Parcel delivered", "سُلّمت الشحنة"],
  EXCEPTION: ["Check the carrier update", "راجع تحديث شركة الشحن"],
};

type ReceiptOrder = { _id: unknown; currency?: string; amountMinor?: number | null; walletMinor?: number | null; checkoutSuccessUrl?: string | null;
  products: { title?: string | null; quantity: number }[] };
type Task = Partial<Pick<InstanceType<typeof ReceiptOutbox>, "_id" | "trackingStatus" | "trackingNumber" | "carrier">>;
function receiptContent(order: ReceiptOrder, task: Task) {
  const arabic = /^https?:\/\/[^/]+\/ar\//i.test(order.checkoutSuccessUrl || "");
  const header = `<div lang="${arabic ? "ar" : "en"}" dir="${arabic ? "rtl" : "ltr"}">`;
  const reference = `<p>${arabic ? "رقم الطلب" : "Order"} <bdi dir="ltr">${escapeHtml(order._id)}</bdi></p>`;
  if (task.trackingStatus) {
    if (!task._id || !task.trackingNumber || !Object.hasOwn(milestones, task.trackingStatus)) throw new Error("Invalid tracking status");
    const url = trackingUrl(carrier.parse(task.carrier), task.trackingNumber);
    const heading = milestones[task.trackingStatus as keyof typeof milestones][arabic ? 1 : 0];
    const tracking = `${task.carrier} · ${task.trackingNumber}`;
    return {
      messageId: `<highstyle-tracking-${createHash("sha256").update(task._id).digest("hex")}@receipts.highstyle.invalid>`,
      subject: `HighStyle · ${heading}`,
      html: `${header}<h1>${heading}</h1>${reference}<a dir="ltr" href="${escapeHtml(url)}">${escapeHtml(tracking)}</a></div>`,
      text: `${heading}\n${order._id}\n${tracking}\n${url}`,
    };
  }
  if (order.amountMinor == null || !Number.isSafeInteger(order.amountMinor)) throw new Error("Missing receipt amount");
  const formatter = new Intl.NumberFormat(arabic ? "ar" : "en", {
    style: "currency", currency: order.currency || "USD", currencyDisplay: "code",
  });
  const scale = scaleFor(order.currency || "USD");
  const amount = formatter.format(order.amountMinor / scale);
  const breakdown = order.walletMinor ? [
    `${arabic ? "المحفظة" : "Wallet"} · ${formatter.format(order.walletMinor / scale)}`,
    `${arabic ? "البطاقة" : "Card"} · ${formatter.format(cardAmountMinor({ ...order, currency: order.currency || "usd" }) / scale)}`,
  ] : [];
  const rows = order.products.map(item => `<tr><td>${escapeHtml(item.title)}</td><td>${escapeHtml(item.quantity)}</td></tr>`).join("");
  const heading = arabic ? "تم استلام الدفعة" : "Payment received";
  return {
    messageId: `<highstyle-order-${order._id}@receipts.highstyle.invalid>`,
    subject: arabic ? "HighStyle · تأكيد الدفع" : "HighStyle payment confirmation",
    html: `${header}<h1>${heading}</h1>${reference}<table>${rows}</table><p>${amount}</p>${breakdown.map(row => `<p>${row}</p>`).join("")}</div>`,
    text: [heading, order._id, amount, ...breakdown].join("\n"),
  };
}

type Message = ReturnType<typeof receiptContent> & { from?: string; to: string };
type Transport = { sendMail(message: Message): Promise<unknown> };
const maxAttempts = 10;
async function dispatchReceipts(transporter: Transport | null, limit = 5) {
  if (!transporter) return 0;
  // A crash during the final send must not leave the task processing forever.
  await ReceiptOutbox.updateMany({
    status: "processing", attempts: { $gte: maxAttempts }, leaseUntil: { $lte: new Date() },
  }, { $set: { status: "failed", lastError: "LEASE_EXPIRED", leaseUntil: null }, $unset: { claimId: 1 } });
  let sent = 0;
  for (let i = 0; i < limit; i++) {
    const now = new Date();
    const claimId = randomUUID();
    const task = await ReceiptOutbox.findOneAndUpdate({ attempts: { $lt: maxAttempts }, $or: [
      { status: "pending", nextAttemptAt: { $lte: now } }, { status: "processing", leaseUntil: { $lte: now } },
    ] }, { $set: { status: "processing", claimId, leaseUntil: new Date(Date.now() + 300000) }, $inc: { attempts: 1 } }, { returnDocument: "after", sort: { createdAt: 1 } });
    if (!task) break;
    const owner = { _id: task._id, claimId, status: "processing" } as const;
    try {
      const order = await Order.findById(task.order).select("customer currency amountMinor walletMinor checkoutSuccessUrl products.title products.quantity").lean();
      const customer = order && await Customer.findById(order.customer).select("email isGuest guestEmail").lean();
      const to = customer?.isGuest ? customer.guestEmail : customer?.email;
      if (!order || !to) throw Object.assign(new Error("Recipient unavailable"), { code: "RECIPIENT_UNAVAILABLE" });
      await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.USER_EMAIL, to, ...receiptContent(order, task),
      });
      const result = await ReceiptOutbox.updateOne(owner, {
        $set: { status: "sent", leaseUntil: null, lastError: null }, $unset: { claimId: 1 },
      });
      sent += result.modifiedCount;
    } catch (error) {
      await ReceiptOutbox.updateOne(owner, { $unset: { claimId: 1 }, $set: {
        status: task.attempts >= maxAttempts ? "failed" : "pending", leaseUntil: null,
        nextAttemptAt: new Date(Date.now() + Math.min(3600000, 1000 * 2 ** task.attempts)), lastError: error instanceof Error && "code" in error ? String(error.code) : "SEND_FAILED",
      } });
    }
  }
  return sent;
}
export { dispatchReceipts, escapeHtml, receiptContent };
