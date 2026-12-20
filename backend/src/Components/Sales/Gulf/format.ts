import { orderMoney } from "@/utils/orderMoney";
import type { Journey } from "./operations";

export type Translate = (ar: string, en: string) => string;

const labels: Record<string, [string, string]> = {
  PAYMENT_PENDING: ["بانتظار الدفع", "Payment pending"],
  PREPARING: ["قيد التجهيز", "Preparing"],
  PENDING: ["قيد الانتظار", "Pending"],
  AUTHORIZED: ["مفوّض", "Authorized"],
  PAID: ["مدفوع", "Paid"],
  CAPTURED: ["محصّل", "Captured"],
  DISPUTED: ["نزاع مالي", "Disputed"],
  REFUNDED: ["مسترد بالكامل", "Refunded"],
  PARTIALLY_REFUNDED: ["مسترد جزئيًا", "Partially refunded"],
  REFUND_PENDING: ["بانتظار تأكيد الاسترداد", "Refund pending"],
  RUNNING: ["قيد المزامنة", "Running"],
  SUCCEEDED: ["تمت المزامنة", "Synced"],
  FAILED: ["فشل", "Failed"],
  SENDING: ["جارٍ الإرسال", "Sending"],
  SENT: ["تم الإرسال", "Sent"],
  RETRY: ["تحتاج إعادة المحاولة", "Retry needed"],
  REVIEW: ["تحتاج مطابقة", "Needs reconciliation"],
  CANCELED: ["ملغى", "Canceled"],
  SHIPPED: ["شُحن", "Shipped"],
  COMPLETED: ["مكتمل", "Completed"],
  DELIVERED: ["تم التسليم", "Delivered"],
  REQUESTED: ["بانتظار المراجعة", "Awaiting review"],
  APPROVED: ["مقبول", "Approved"],
  VERIFIED: ["تم التحقق من الشحن", "Tracking verified"],
  RECEIVED: ["استلمه المستودع", "Received at warehouse"],
  REJECTED: ["مرفوض", "Rejected"],
  SIZE: ["المقاس", "Size"],
  CHANGE: ["تغيير الرأي", "Changed mind"],
  WRONG: ["منتج خاطئ", "Wrong item"],
  DEFECT: ["عيب", "Defect"],
  LABEL_CREATED: ["صدرت البوليصة", "Label created"],
  PICKED_UP: ["استلم الناقل الشحنة", "Picked up"],
  IN_TRANSIT: ["قيد النقل", "In transit"],
  CUSTOMS_CLEARANCE: ["التخليص الجمركي", "Customs clearance"],
  OUT_FOR_DELIVERY: ["قيد التوصيل", "Out for delivery"],
  EXCEPTION: ["مشكلة في الشحن", "Delivery exception"],
};

export function label(value: string | null, t: Translate) {
  if (!value) return "—";
  return Object.prototype.hasOwnProperty.call(labels, value) ? t(...labels[value]) : value;
}

export function time(value: string | null, locale: string) {
  if (!value || !Number.isFinite(Date.parse(value))) return "—";
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export function money(order: Journey, minor: number | null, locale: string) {
  if (minor == null || ![100, 1000].includes(order.scale)) return "—";
  return orderMoney({ finalTotal: minor / order.scale, currency: order.currency }, locale);
}
