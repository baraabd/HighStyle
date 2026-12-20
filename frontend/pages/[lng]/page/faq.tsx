import CommonLayout from "../../../components/shop/common-layout";
import LocalLink from "../../../components/LocalLink";
import useStoreText from "../../../components/storefront/useStoreText";

export default function FAQ() {
  const { text, locale } = useStoreText();
  const ar = locale === "ar";
  const title = ar ? "الأسئلة الشائعة" : "Frequently asked questions";
  const questions = [
    [ar ? "متى تتأكد الكمية؟" : "When is stock confirmed?", text("stockNote")],
    [ar ? "كيف أتابع طلبي؟" : "How do I track an order?", ar ?
      "افتح طلباتي ثم اختر عرض الطلب لتتبع حالته. تظهر معلومات الشحنة عند توفرها." :
      "Open My orders, then View order. Shipment details appear there when available."],
    [ar ? "هل أحتاج إلى الدفع مرة أخرى؟" : "Should I pay again if confirmation is delayed?", text("confirmingBody")],
  ];
  if (process.env.NEXT_PUBLIC_GULF_ENABLED === "true") {
    questions.push([ar ? "متى أطلب إرجاع طلب خليجي؟" : "When can I request a Gulf return?", ar ?
      "افتح تفاصيل الطلب خلال 14 يومًا من تأكيد التسليم. تحقق من أهلية المنتج وانتظر إذن الإرجاع قبل الشحن." :
      "Open the order within 14 days of confirmed delivery. Check product eligibility and wait for return authorization before shipping."]);
  }
  return <CommonLayout title={title}>
    <section className="hs-container hs-page-space hs-confirmation">
      <div className="hs-page-heading"><h1>{title}</h1></div>
      {questions.map(([question, answer]) => <details className="hs-card" key={question}>
        <summary>{question}</summary><p>{answer}</p>
      </details>)}
      <div className="hs-confirmation-actions"><LocalLink className="hs-button" href="/page/account/orders">{text("orders")}</LocalLink></div>
    </section>
  </CommonLayout>;
}
