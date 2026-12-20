import { trackingUrl } from "../Gulf/shipping/link";
import { scaleFor, carrier } from "../Gulf/pricing";
import { createHash, randomUUID } from "node:crypto";
import ReceiptOutbox = require("../Model/receiptOutboxModel");
import Order = require("../Model/orderModel");
import Customer = require("../Model/customerModel");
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

type ReceiptOrder = { _id: unknown; currency?: string; amountMinor?: number | null; checkoutSuccessUrl?: string | null;
  products: { title?: string | null; quantity: number }[] };
function trackingAction(order: ReceiptOrder, arabic: boolean, delivered: boolean, carrierUrl: string) {
  if (process.env.HIGHSTYLE_MAISON_ENABLED !== "true") return { html: "", text: "" };
  let target = carrierUrl;
  let label = arabic ? "خيارات تأجيل التسليم أو تعديل العنوان لدى الناقل، إن توفّرت" :
    "Check rescheduling or address options with the carrier";
  if (delivered) {
    // Never mutate delivery on a GET or rely on a destination supplied by the recipient.
    const origin = process.env.FRONTEND_URL;
    if (!origin || !/^[a-f0-9]{24}$/i.test(String(order._id))) return { html: "", text: "" };
    try {
      const url = new URL(origin);
      if (url.username || url.password || (url.protocol !== "https:" &&
          !(process.env.NODE_ENV !== "production" && url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)))) {
        return { html: "", text: "" };
      }
      url.pathname = arabic ? "/ar/page/account/profile" : "/en/page/account/profile";
      url.search = new URLSearchParams({ purchase: String(order._id) }).toString();
      url.hash = "";
      target = url.href;
      label = arabic ? "راجع الطلب وأكّد الاستلام بعد وصول جميع الطرود" : "Review and confirm once all parcels arrive";
    } catch { return { html: "", text: "" }; }
  }
  return {
    html: `<p><a href="${escapeHtml(target)}" style="display:inline-block;padding:12px 18px;background:#282722;color:#fff">${label}</a></p>`,
    text: `\n${label}\n${target}`,
  };
}

type Task = Partial<Pick<InstanceType<typeof ReceiptOutbox>, "_id" | "trackingStatus" | "trackingNumber" | "carrier">>;
function receiptContent(order: ReceiptOrder, task: Task) {
  const arabic = /^https?:\/\/[^/]+\/ar\//i.test(order.checkoutSuccessUrl || "");
  const header = `<div lang="${arabic ? "ar" : "en"}" dir="${arabic ? "rtl" : "ltr"}">`;
  const reference = `<p>${arabic ? "رقم الطلب" : "Order"} <bdi dir="ltr">${escapeHtml(order._id)}</bdi></p>`;
  if (task.trackingStatus) {
    if (!task._id || !task.trackingNumber || !Object.hasOwn(milestones, task.trackingStatus)) throw new Error("Invalid tracking status");
    const url = trackingUrl(carrier.parse(task.carrier), task.trackingNumber);
    const action = trackingAction(order, arabic, task.trackingStatus === "DELIVERED", url);
    const heading = milestones[task.trackingStatus as keyof typeof milestones][arabic ? 1 : 0];
    const tracking = `${task.carrier} · ${task.trackingNumber}`;
    return {
      messageId: `<highstyle-tracking-${createHash("sha256").update(task._id).digest("hex")}@receipts.highstyle.invalid>`,
      subject: `HighStyle · ${heading}`,
      html: `${header}<h1>${heading}</h1>${reference}<a dir="ltr" href="${escapeHtml(url)}">${escapeHtml(tracking)}</a>${action.html}</div>`,
      text: `${heading}\n${order._id}\n${tracking}\n${url}${action.text}`,
    };
  }
  if (order.amountMinor == null || !Number.isSafeInteger(order.amountMinor)) throw new Error("Missing receipt amount");
  const formatter = new Intl.NumberFormat(arabic ? "ar" : "en", {
    style: "currency", currency: order.currency || "USD", currencyDisplay: "code",
  });
  const amount = formatter.format(order.amountMinor / scaleFor(order.currency || "USD"));
  const rows = order.products.map(item => `<tr><td>${escapeHtml(item.title)}</td><td>${escapeHtml(item.quantity)}</td></tr>`).join("");
  const heading = arabic ? "تم استلام الدفعة" : "Payment received";
  return {
    messageId: `<highstyle-order-${order._id}@receipts.highstyle.invalid>`,
    subject: arabic ? "HighStyle · تأكيد الدفع" : "HighStyle payment confirmation",
    html: `${header}<h1>${heading}</h1>${reference}<table>${rows}</table><p>${amount}</p></div>`,
    text: `${heading}\n${order._id}\n${amount}`,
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
      const order = await Order.findById(task.order).select("customer currency amountMinor checkoutSuccessUrl products.title products.quantity").lean();
      const customer = order && await Customer.findById(order.customer).select("email deliveryUpdates").lean();
      if (!order || !customer?.email) throw Object.assign(new Error("Recipient unavailable"), { code: "RECIPIENT_UNAVAILABLE" });
      // Check consent at dispatch, even if a notice was queued before preferences changed.
      if (task.trackingStatus && customer.deliveryUpdates === false) {
        await ReceiptOutbox.updateOne(owner, {
          $set: { status: "suppressed", leaseUntil: null, lastError: null }, $unset: { claimId: 1 },
        });
        continue;
      }
      await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.USER_EMAIL, to: customer.email, ...receiptContent(order, task),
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
