import type { Address } from "../../GraphQL/Queries/orderQueries";
import type { Delivery } from "../gulf/operations";
import type { Country, Installment, Copy } from "../gulf/presentation";
import { isRecord } from "../../../shared/record.ts";

type Destination = Address & Delivery & { paymentMethod?: Installment };
type Estimate = { carrier: string; deliveryDaysMin: number; deliveryDaysMax: number };

function field(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 200;
}

export function readAddress(value: unknown): Address | null {
  if (!isRecord(value)) return null;
  const { street, city, state, postalCode, country } = value;
  return field(street) && field(city) && field(state) && field(postalCode) && field(country)
    ? { street, city, state, postalCode, country } : null;
}

export function readDestination(value: unknown, region: Country): Destination | null {
  const address = readAddress(value);
  if (!address || address.country !== region || !isRecord(value)) return null;
  const { firstName, lastName, phone, shortAddress, paymentMethod } = value;
  if (!field(firstName) || !field(lastName) || !field(phone) || (region === "SA" && !field(shortAddress))) return null;
  return {
    ...address, firstName, lastName, phone,
    ...(region === "SA" && field(shortAddress) && { shortAddress }),
    ...(paymentMethod === "TABBY" || paymentMethod === "TAMARA" ? { paymentMethod } : {}),
  };
}

export function readEstimate(value: unknown): Estimate | null {
  if (!isRecord(value)) return null;
  const { carrier, deliveryDaysMin, deliveryDaysMax } = value;
  if (!field(carrier) || typeof deliveryDaysMin !== "number" || typeof deliveryDaysMax !== "number" ||
    !Number.isInteger(deliveryDaysMin) || !Number.isInteger(deliveryDaysMax) || deliveryDaysMin < 1 ||
    deliveryDaysMax > 90 || deliveryDaysMin > deliveryDaysMax) return null;
  return { carrier, deliveryDaysMin, deliveryDaysMax };
}

export function paymentMessage(error: unknown, t: Copy) {
  const first: unknown = isRecord(error) && Array.isArray(error.errors) ? error.errors[0] : null;
  const code = isRecord(first) && isRecord(first.extensions) ? first.extensions.code : null;
  switch (code) {
    case "BAD_USER_INPUT": return t("Check the mobile number, postal code and address for this destination.",
      "راجع رقم الجوال والرمز البريدي والعنوان لهذه الوجهة.");
    case "CONFLICT": return t("Check your orders first. If no payment is pending, refresh the rates and review stock.",
      "راجع طلباتك أولًا. إذا لم يكن هناك دفع معلّق، فحدّث الأسعار وتحقّق من المخزون.");
    case "UNAUTHENTICATED":
    case "FORBIDDEN": return t("Sign in again and check your orders before retrying.", "سجّل الدخول مجددًا وراجع طلباتك قبل إعادة المحاولة.");
    case "RATE_LIMITED": return t("Please wait a minute before retrying.", "انتظر دقيقة قبل إعادة المحاولة.");
    default: return t("We couldn't confirm the payment session. Check your connection and your orders before retrying.",
      "تعذّر تأكيد جلسة الدفع. تحقّق من اتصالك وراجع طلباتك قبل إعادة المحاولة.");
  }
}

export function sellerMessage(days: number, locale: string) {
  const count = new Intl.NumberFormat(locale, { style: "unit", unit: "day", unitDisplay: "long" }).format(days);
  return locale === "ar" ? "تقدير البائع لوصول كل الشحنات خلال " + count : "Seller estimate for all shipments · within " + count;
}

export function readSellerDays(value: unknown) {
  if (!isRecord(value)) return null;
  const { sellerDays } = value;
  return typeof sellerDays === "number" && Number.isInteger(sellerDays) && sellerDays >= 1 && sellerDays <= 90 ? sellerDays : null;
}
