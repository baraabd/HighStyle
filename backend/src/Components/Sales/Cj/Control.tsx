import { useState } from "react";
import { PauseCircle, PlayCircle } from "react-feather";
import ActionDialog from "@/CommonComponents/ActionDialog";
import { hasValidReason } from "./actions";
import type { Overview, Panel } from "./operations";
import styles from "./cj.module.css";

export default function Control({ data, t, execute }: { data: Overview } & Omit<Panel, "locale">) {
  const [confirm, setConfirm] = useState<boolean | null>(null);
  const [invalid, setInvalid] = useState(false);
  const close = () => { setInvalid(false); setConfirm(null); };
  const button = data.paused ? t("استئناف الإرسال", "Resume dispatch") : t("إيقاف الإرسال", "Pause dispatch");
  return <section className={styles.summary} aria-label={t("حالة الإرسال", "Dispatch status")}>
    <div>
      <strong data-paused={data.paused}>{data.paused ? t("الإرسال متوقف", "Dispatch paused") : t("الإرسال مسموح", "Dispatch enabled")}</strong>
      {data.paused && data.reason && <p dir="auto">{data.reason}</p>}
    </div>
    <dl>{([
      ["queued", t("انتظار", "Queued")], ["active", t("نشطة", "Active")], ["delayed", t("مؤجّلة", "Delayed")], ["failed", t("فشلت", "Failed")],
    ] as const).map(([field, caption]) =>
      <div key={field}><dt>{caption}</dt><dd className={field === "failed" && data.failed > 0 ? styles.alert : ""}>{data[field]}</dd></div>)}
    </dl>
    <button type="button" aria-haspopup="dialog" onClick={() => setConfirm(!data.paused)}>
      {data.paused ? <PlayCircle size={18} aria-hidden /> : <PauseCircle size={18} aria-hidden />}{button}
    </button>
    {confirm !== null && confirm !== data.paused && <ActionDialog title={button} confirm={button} cancel={t("إلغاء", "Cancel")} destructive={confirm}
      onDismiss={close} onConfirm={async form => {
        const reason = String(form.get("reason") ?? "").trim();
        if (!hasValidReason(reason)) { setInvalid(true); return; }
        await execute("pause", { revision: data.revision, paused: confirm, reason });
        close();
      }}>
      <p>{confirm ? t("سيؤجَّل إرسال الطلبات الجديدة إلى CJ. سيستمر تسجيل المدفوعات. لا يؤثر الإيقاف على الطلبات المُرسلة سابقًا.",
        "New CJ orders will wait in the queue. Payment events are still recorded. Already submitted orders are unaffected.") :
        t("سيُستأنف إرسال الطلبات المؤجّلة إلى بيئة اختبار CJ.", "Queued orders can now be sent to the CJ sandbox.")}</p>
      <label className={styles.note}>{t("سبب القرار لسجل التدقيق", "Reason for the audit log")}
        <input type="text" required name="reason" dir="auto" minLength={3} maxLength={240} aria-invalid={invalid} onChange={() => setInvalid(false)} />
      </label>
      {invalid && <p role="alert" className={styles.alert}>{t("اكتب سببًا من 3 أحرف على الأقل.", "Use at least three characters for the reason.")}</p>}
    </ActionDialog>}
  </section>;
}
