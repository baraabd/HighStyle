import { useEffect, useRef, useState, type ComponentProps } from "react";
import { useQuery } from "@apollo/client/react";
import { DELIVERY } from "./operations";
import DeliveryActions from "./DeliveryActions";
import styles from "./delivery.module.css";

type Props = { orderId: string; locale: string; close: () => void };
type Submit = ComponentProps<typeof DeliveryActions>["submit"];

export default function DeliveryDialog({ orderId, locale, close }: Props) {
  const panel = useRef<HTMLDialogElement>(null);
  const locked = useRef(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const { data, error, loading, refetch } = useQuery(DELIVERY, {
    variables: { orderId }, fetchPolicy: "network-only", notifyOnNetworkStatusChange: true,
  });
  const ar = locale === "ar";
  const t = (arabic: string, english: string) => ar ? arabic : english;
  const order = data?.getOrderById;
  const delivery = data?.manageOrderTracking;

  useEffect(() => {
    const dialog = panel.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const submit: Submit = async run => {
    if (locked.current || loading || error) return;
    locked.current = true;
    setSaving(true);
    setNotice("");
    let confirmed = false;
    try {
      const result = await run();
      confirmed = Boolean(result.data?.result);
    } catch {
      // A stale revision must be reloaded before another edit.
    } finally {
      try {
        await refetch();
        setNotice(confirmed ? t("حُفظ التغيير.", "Change saved.") :
          t("تعذّر تأكيد التغيير. راجع آخر حالة قبل إعادة المحاولة.", "Change unconfirmed. Review the refreshed order before trying again."));
      } catch {
        setNotice(t("تعذّر تحديث الطلب. تحقق من حالته قبل إعادة المحاولة.", "Refresh failed. Check the order before retrying."));
      }
      locked.current = false;
      setSaving(false);
    }
  };

  return <dialog ref={panel} className={styles.dialog} dir={ar ? "rtl" : "ltr"} aria-labelledby="delivery-title"
    onCancel={event => { event.preventDefault(); if (!saving) close(); }}>
    <header>
      <div><h2 id="delivery-title">{t("التوصيل والاستبدال", "Delivery & exchanges")}</h2><bdi>{orderId}</bdi></div>
      <button type="button" disabled={saving} onClick={close}>{t("إغلاق", "Close")}</button>
    </header>
    <div role="status" className={styles.notice}>
      {saving ? t("جارٍ الحفظ…", "Saving…") : loading ? t("جارٍ التحديث…", "Refreshing…") : notice}
    </div>
    {!loading && (error || !order || !delivery
      ? <p role="alert">{t("تعذّر تحميل تفاصيل التوصيل.", "Unable to load delivery details.")}
          <button type="button" onClick={() => void refetch().catch(() => undefined)}>{t("إعادة المحاولة", "Retry")}</button>
        </p>
      : <fieldset disabled={saving} aria-busy={saving}>
          <div className={styles.products}>
            {order.products.map((item, index) => <div key={index}>
              <strong>{item.quantity} × <bdi>{item.title || item.productId}</bdi></strong>
              <bdi>{[item.size, item.color].filter(Boolean).join(" / ")}</bdi>
            </div>)}
          </div>
          <DeliveryActions order={order} delivery={delivery} t={t} locale={locale} submit={submit} />
        </fieldset>)}
  </dialog>;
}

