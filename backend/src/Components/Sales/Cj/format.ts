import { label, type Translate } from "../Gulf/format";

const phases: Record<string, [string, string]> = {
  DELAYED: ["مؤجّلة", "Delayed"],
  DONE: ["تمّت المزامنة", "Synced"],
  QUEUED: ["بانتظار التنفيذ", "Queued"],
  PENDING: ["دُفع للمورّد", "Supplier paid"],
  PROCESSING: ["قيد التجهيز", "Preparing"],
  UNPAID: ["بانتظار دفع المورّد", "Awaiting supplier payment"],
  CLOSED: ["مغلق", "Closed"],
  SUCCESS: ["نجحت", "Success"],
  FAILED_TRANSIENT: ["خطأ مؤقت", "Temporary failure"],
  FAILED_PERMANENT: ["فشل نهائي", "Permanent failure"],
  RECONCILING: ["جارٍ التحقق لدى المورّد", "Reconciling with supplier"],
};

export function phase(status: string, t: Translate) {
  return Object.hasOwn(phases, status) ? t(...phases[status]) : label(status, t);
}

export function countryName(code: string, locale: string) {
  return /^[A-Z]{2}$/.test(code) ? new Intl.DisplayNames(locale, { type: "region" }).of(code) ?? code : code;
}
