import type { ReactNode } from "react";
import { useState, useRef } from "react";
import useStoreText from "../storefront/useStoreText";
import Icon from "../storefront/Icon";
import { variant } from "./presentation";

export function useAccountText() {
  const store = useStoreText();
  return { ...store, t: (arabic: string, english: string) => store.locale === "ar" ? arabic : english };
}

export function Loading() {
  const { t } = useAccountText();
  return <div className="ac-feedback" role="status"><span className="hs-spinner" />{t("جارٍ تحميل التفاصيل…", "Loading details…")}</div>;
}

export function Retry({ retry }: { retry: () => Promise<unknown> }) {
  const { t, text } = useAccountText();
  return <div role="alert" className="ac-feedback">
    {t("تعذّر تحميل التفاصيل.", "We couldn’t load the details.")}
    <button className="ac-link" onClick={() => void retry().catch(() => undefined)}>{text("retry")}</button>
  </div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="ac-feedback"><Icon name="info" /> <span>{children}</span></div>;
}

export function ItemTitle({ item }: { item: { title: string | null; quantity: number; size: string | null; color: string | null } }) {
  const { text } = useAccountText();
  return <div className="ac-item-title"><h3 dir="auto">{item.title || text("items")}</h3>
    <span>{text("quantity")} × {item.quantity}{variant(item) && <> · <bdi>{variant(item)}</bdi></>}</span>
  </div>;
}

// Keep a single in-flight action per form, including rapid taps before React re-renders.
export function useAction() {
  const { t } = useAccountText();
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  async function run(action: () => Promise<unknown>, success: string, refresh?: () => Promise<unknown>) {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setFailed(false);
    setMessage("");
    try {
      await action();
      setMessage(success);
    } catch {
      setFailed(true);
      setMessage(t("تعذّر تنفيذ الطلب. تحقّق من الحالة الحالية قبل المحاولة مجددًا.", "The request could not be completed. Check the latest status before retrying."));
    } finally {
      if (refresh) await refresh().catch(() => undefined);
      setPending(false);
      running.current = false;
    }
  }
  const feedback = <div role={failed ? "alert" : "status"} className={failed ? "ac-error" : "ac-success"}>
    {pending ? t("جارٍ التنفيذ…", "Working…") : message}
  </div>;
  return { pending, run, feedback };
}
