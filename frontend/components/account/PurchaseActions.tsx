import { useState } from "react";
import type { Purchase, PurchaseLine } from "../../../API/Domain/account";
import type { Copy } from "../gulf/presentation";
import { useExperience } from "../storefront/Experience";
import { currencyScale, formatMoney } from "../storefront/commerce";
import { orderDate, statusText } from "../storefront/OrderSummary";
import useCustomer from "../storefront/useCustomer";
import useStoreText from "../storefront/useStoreText";
import type { AccountClient } from "./client";
import css from "./account.module.css";

export type PurchaseProps = { client: AccountClient; purchase: Purchase; t: Copy };
type Progress = "ready" | "saving" | "saved" | "error";

export function Receipt({ purchase, t }: Pick<PurchaseProps, "purchase" | "t">) {
  const { locale, text } = useStoreText();
  const { customer } = useCustomer();
  const scale = currencyScale(purchase.currency);
  const money = (minor: number) => formatMoney(minor / scale, locale, purchase.currency);
  return <section className={css.invoice}>
    <p className={css.kicker}>HIGHSTYLE</p>
    <h3>{t("Purchase invoice", "فاتورة الشراء")}</h3>
    <p>{text("orderReference")} <bdi>{purchase.id}</bdi> · {orderDate(purchase.createdAt, locale)}</p>
    {customer && <p><bdi>{customer.firstname} {customer.lastname}</bdi> · <bdi>{customer.email}</bdi></p>}
    <p>{statusText(purchase.paymentStatus, text)}</p>
    {purchase.items.map((line, index) => <div key={line.id ?? index} className={css.line}>
      <span>{line.quantity} × <bdi>{line.title}</bdi> <bdi>{line.variant}</bdi></span>
      {line.totalMinor != null && <bdi>{money(line.totalMinor)}</bdi>}
    </div>)}
    <div className={css.line}>
      <strong>{text("total")}</strong><bdi>{formatMoney(purchase.total, locale, purchase.currency)}</bdi>
    </div>
    {purchase.refundedMinor > 0 && <div className={css.line}>
      <strong>{t("Refunded", "المبلغ المسترد")}</strong><bdi>{money(purchase.refundedMinor)}</bdi>
    </div>}
    <p className={css.note}>{t("For your records. This is not a tax invoice.", "نسخة للسجلات الشخصية. لا تُعدّ فاتورة ضريبية.")}</p>
    <button className={css.action} type="button" onClick={() => window.print()}>{t("Print or save PDF", "طباعة أو حفظ PDF")}</button>
  </section>;
}

export function Acknowledge({ purchase, client, t }: PurchaseProps) {
  const { track } = useExperience();
  const [state, setState] = useState<Progress>(purchase.receivedAt ? "saved" : "ready");
  if (purchase.orderStatus !== "DELIVERED" && purchase.orderStatus !== "COMPLETED") return null;
  async function received() {
    setState("saving");
    try {
      await client.received(purchase.id);
      setState("saved");
      track("notice_action");
    } catch {
      setState("error");
      track("account_error");
    }
  }
  return <div className={css.notice}>
    {state === "saved" ? <span role="status">{t("Receipt confirmed.", "أكّدت الاستلام.")}</span> : <>
      <p>{t("The order is marked delivered. Confirm only when all parcels are with you.",
        "سُجل الطلب كمُسلّم. أكّد الاستلام بعد وصول جميع الطرود إليك فقط.")}</p>
      <button type="button" className={css.primary} disabled={state === "saving"} onClick={() => void received()}>
        {t("I received all items", "استلمت جميع القطع")}</button>
      {state === "error" && <p role="alert">{t("Unable to confirm. Please retry.", "تعذّر التأكيد. أعد المحاولة.")}</p>}
    </>}
  </div>;
}

export function Warranty({ client, orderId, line, t }: Omit<PurchaseProps, "purchase"> & { orderId: string; line: PurchaseLine }) {
  const { track } = useExperience();
  const [date, setDate] = useState(line.warrantyReminder ?? "");
  const [state, setState] = useState<Progress>("ready");
  if (!line.id) return null;
  async function save() {
    if (!line.id || state === "saving") return;
    setState("saving");
    try {
      await client.warranty(orderId, line.id, date || null);
      setState("saved");
      track("account_preference");
    } catch {
      setState("error");
      track("account_error");
    }
  }
  return <form className={css.warranty} onSubmit={event => { event.preventDefault(); void save(); }}>
    <label>
      <bdi>{line.title} {line.variant}</bdi>
      <span>{t("Warranty expiry", "انتهاء الضمان")}</span>
      <input type="date" value={date} onChange={event => {
        setDate(event.currentTarget.value);
        setState("ready");
      }} disabled={state === "saving"} />
    </label>
    <button type="submit" className={css.action} disabled={state === "saving"}>{t("Save", "حفظ")}</button>
    {state === "saved" && <small role="status">{date ? t("Date saved.", "حُفظ التاريخ.") : t("Date cleared.", "مُسح التاريخ.")}</small>}
    {state === "error" && <small role="alert">{t("Could not save. Please retry.", "تعذّر الحفظ. أعد المحاولة.")}</small>}
  </form>;
}
