import { useEffect, useState } from "react";
import { validFeedback, type BuyerFeedback, type Signal } from "../../../API/shared/buyerFeedback.ts";
import type { Product } from "./commerce";
import { useExperience } from "./Experience";
import useStoreText from "./useStoreText";
import css from "./productDetails.module.css";

const groups: { label: [string, string]; keys: Signal[]; fit?: boolean }[] = [
  { label: ["Highlights", "نقاط القوة"], keys: ["quality", "comfort"] },
  { label: ["Concerns", "الملاحظات السلبية"], keys: ["poorQuality", "uncomfortable"] },
  { fit: true, label: ["Fit", "دقة المقاس"], keys: ["trueFit", "small", "large"] },
];

const labels: Record<Signal, [string, string]> = {
  comfort: ["Comfortable", "مريح"], quality: ["Good quality", "جودة جيدة"],
  poorQuality: ["Poor quality", "جودة ضعيفة"], uncomfortable: ["Uncomfortable", "غير مريح"],
  small: ["Runs small", "أصغر من المتوقع"], large: ["Runs large", "أكبر من المتوقع"],
  trueFit: ["True to size", "مطابق للمقاس"],
};

export default function BuyerSummary({ product }: { product: Product }) {
  const { locale } = useStoreText();
  const { track } = useExperience();
  const ar = locale === "ar";
  const l = ar ? 1 : 0;
  const [feedback, setFeedback] = useState<BuyerFeedback | "loading" | "error" | null>("loading");
  useEffect(() => {
    const controller = new AbortController();
    async function readFeedback() {
      try {
        const response = await fetch("/api/buyer-insights/" + encodeURIComponent(product.id), {
          signal: controller.signal, credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
        });
        if (!response.ok) throw new Error("Review summary unavailable");
        const report: unknown = await response.json();
        if (report !== null && !validFeedback(report)) throw new Error("Invalid review summary");
        if (!controller.signal.aborted) setFeedback(report);
      } catch {
        if (controller.signal.aborted) return;
        setFeedback("error");
        track("product_error");
      }
    }
    void readFeedback();
    return () => controller.abort();
  }, [product.id, track]);

  return <section className={css.feedback} aria-labelledby="buyer-title">
    <h2 id="buyer-title">{ar ? "آراء المشترين" : "Buyer feedback"}</h2>
    {feedback === "loading" ? <p role="status">{ar ? "جارٍ تحميل التقييمات…" : "Loading feedback…"}</p> :
      feedback === "error" ? <p>{ar ? "تعذّر تحميل الملخّص. يمكنك قراءة التقييمات أدناه." : "Summary unavailable. Read the reviews below."}</p> :
      !feedback ? <p>{ar ? "نحتاج إلى ثلاثة تقييمات من مشترين موثّقين على الأقل لإظهار الملخّص." :
        "A summary appears once at least three verified buyers have reviewed this item."}</p> :
      <>
        <div className={css.rating}>
          <strong><bdi>{(feedback.stars / feedback.count).toFixed(1)} / 5</bdi></strong>
          <span>{ar ? "عدد تقييمات المشترين الموثّقة في العيّنة الأخيرة" : "Recent verified buyer reviews sampled"} · {feedback.count}</span>
        </div>
        <div className={css.groups}>
          {groups.map(({ label, keys, fit }) => {
            if (fit && !product.sizes?.length) return null;
            const mentions = keys.filter(key => feedback.signals[key] > 0);
            return <div key={label[0]}>
              <h3>{label[l]}</h3>
              {mentions.length ? mentions.map(key => <p key={key}>{labels[key][l]} · {feedback.signals[key]}</p>) :
                <p>{ar ? "لا توجد إشارات واضحة" : "No clear mentions"}</p>}
              {fit && feedback.trueSizes.filter(group => product.sizes?.includes(group.size)).map(group =>
                <strong key={group.size}><bdi>{group.size}</bdi> · {ar ? "مطابق لدى" : "True to size for"} <bdi>{group.votes}/{group.total}</bdi></strong>)}
            </div>;
          })}
        </div>
        <p>{ar ? "يُحصي الملخص العبارات الصريحة باللغتين العربية والإنجليزية مرة واحدة لكل مشترٍ. عدد الإشارات يختلف عن عدد التقييمات." :
          "Explicit English and Arabic phrases are counted once per buyer. Each review may mention several topics or none."}</p>
      </>}
  </section>;
}
