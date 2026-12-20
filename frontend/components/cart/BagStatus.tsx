import useStoreText from "../storefront/useStoreText";
import type useBag from "./useBag";
import styles from "./bag.module.css";

const messages = {
  conflict: ["Stock or the bag changed. Discard local edits to review the current bag.", "تغيّر المخزون أو محتوى الحقيبة. تخلّ عن التعديلات المحلية لمراجعة الحقيبة الحالية."],
  offline: ["Offline. Edits will sync when your connection returns.", "أنت غير متصل. ستتم مزامنة التعديلات عند عودة الاتصال."],
  unavailable: ["Sync paused. Prices will be checked when it resumes.", "المزامنة متوقفة مؤقتًا. سنراجع الأسعار عند استئنافها."],
  session: ["Sign in again to continue.", "سجّل الدخول مجددًا للمتابعة."],
  volatile: ["Keep this page open. Changes could not be saved to this device.", "اترك الصفحة مفتوحة. تعذّر حفظ التعديلات على هذا الجهاز."],
  updating: ["Checking availability and offers…", "نتحقق من التوفر والعروض…"],
  unavailableItem: ["Some items are unavailable. Try reducing quantities or removing items.", "بعض المنتجات غير متوفرة. جرّب تقليل الكمية أو إزالة منتج."],
};

export default function BagStatus({ bag }: { bag: ReturnType<typeof useBag> }) {
  const { text, locale } = useStoreText();
  const ar = locale === "ar";
  const state = bag.failure ?? (bag.pending ? "updating" : bag.cart && !bag.cart.quoteKey ? "unavailableItem" : null);
  if (!state && !bag.volatile) return null;
  return <div role="status" className={styles.status}>
    {state && <span>{messages[state][ar ? 1 : 0]}</span>}
    {bag.volatile && <strong>{messages.volatile[ar ? 1 : 0]}</strong>}
    {bag.failure && !bag.error && <button type="button" disabled={bag.syncing} onClick={bag.refresh}>{text("retry")}</button>}
    {bag.pending && <button type="button" disabled={bag.syncing} onClick={bag.discard}>
      {ar ? "تجاهل التعديلات المحلية" : "Discard local edits"}
    </button>}
  </div>;
}
