import { useState } from "react";
import { ArrowRight, Check } from "react-feather";
import { time } from "../Gulf/format";
import { nextStep, stages, validTracking } from "./actions";
import { phase } from "./format";
import type { CjOrder, Panel, Overview } from "./operations";
import styles from "./cj.module.css";

function Simulation({ order, t, locale, execute }: Panel & { order: CjOrder }) {
  const [tracking, setTracking] = useState("");
  const { orderId, status } = order;
  const step = nextStep(order);
  const position = stages.findIndex(stage => status === stage);
  const number = validTracking(tracking);
  return <article className={styles.panel} id="cj-selected-order">
    <div className={styles.spread}>
      <h2>{t("محاكاة الشحن", "Simulate fulfillment")}</h2>
      <bdi>{time(order.updatedAt, locale)}</bdi>
    </div>
    <dl className={styles.facts}>
      <div><dt>HighStyle</dt><dd><bdi>{orderId}</bdi></dd></div>
      <div><dt>CJ</dt><dd><bdi>{order.cjOrderId || "—"}</bdi></dd></div>
      <div><dt>{t("شركة الشحن", "Carrier")}</dt><dd><bdi>{order.carrier || "—"}</bdi></dd></div>
      <div><dt>{t("رقم التتبع", "Tracking number")}</dt><dd><bdi>{order.trackingNumber || "—"}</bdi></dd></div>
    </dl>
    {position < 0 ? <p className={styles.notice}>{phase(status, t)}</p> :
      <ol className={styles.timeline} aria-label={t("مراحل الطلب", "Order progress")}>
        {stages.map((stage, index) => <li key={stage} aria-current={status === stage ? "step" : undefined} data-done={index < position}>
          <span>{index < position ? <Check size={14} aria-hidden /> : index + 1}</span>{phase(stage, t)}
        </li>)}
      </ol>}
    {order.pendingAction && <p role="status">{t("بانتظار تأكيد الإجراء من المورّد.", "Waiting for the supplier to confirm this step.")}</p>}
    {step && <>
      <button type="button" className={styles.primary} onClick={() => void execute("simulate", { orderId, expectedStatus: status, action: step.action })}>
        {step.action === "PAY" ? t("محاكاة دفع المورّد", "Simulate supplier payment") :
          <>{t("الانتقال إلى", "Advance to")} {phase(step.target, t)}</>}
        <ArrowRight className={styles.forward} size={16} aria-hidden />
      </button>
      {step.canTrack && <form className={styles.tracking} onSubmit={event => {
        event.preventDefault();
        if (number) void execute("simulate", { orderId, expectedStatus: status, action: "TRACK", trackingNumber: number });
      }}>
        <label>{t("رقم تتبع تجريبي", "Test tracking number")}
          <input type="text" dir="ltr" name="tracking" value={tracking} autoComplete="off" maxLength={48} required placeholder="HS-DE-1024"
            onChange={event => setTracking(event.target.value)} aria-invalid={Boolean(tracking) && !number} aria-describedby="tracking-format" />
        </label>
        <button type="submit" disabled={!number || order.trackingNumber === number}>
          {order.trackingNumber ? t("استبدال الرقم", "Replace number") : t("إضافة الرقم", "Add number")}
        </button>
        <p id="tracking-format">{t("من 5 إلى 48 خانة من الأحرف اللاتينية والأرقام والشرطات.", "Use 5–48 letters A–Z, digits or hyphens.")}</p>
      </form>}
    </>}
  </article>;
}

export default function Orders({ orderId, orders, ...panel }: Panel & Pick<Overview, "orders"> & { orderId?: string }) {
  const [id, setId] = useState(orderId ?? orders[0]?.orderId ?? "");
  const selected = id ? orders.find(item => item.orderId === id) : orders[0];
  const { t } = panel;
  if (!orders.length) return <p className={styles.panel}>{t("ستظهر الطلبات هنا بعد تأكيد الدفع التجريبي في المتجر.", "Orders appear here after the store confirms a test payment.")}</p>;
  return <section className={styles.workspace}>
    <div className={styles.orderList} role="group" aria-label={t("آخر الطلبات", "Recent orders")}>
      {orders.map(order => <button key={order.orderId} type="button" aria-pressed={selected?.orderId === order.orderId}
        aria-controls="cj-selected-order" onClick={() => setId(order.orderId)}>
        <bdi>#{order.orderId}</bdi><strong>{phase(order.status, t)}</strong>
        <bdi>{order.trackingNumber || time(order.updatedAt, panel.locale)}</bdi>
      </button>)}
    </div>
    {selected ? <Simulation key={selected.orderId} order={selected} {...panel} /> :
      <p className={styles.panel}>{t("الطلب المحدد خارج قائمة الطلبات الأخيرة.", "Selected order is outside the recent order list.")}</p>}
  </section>;
}
