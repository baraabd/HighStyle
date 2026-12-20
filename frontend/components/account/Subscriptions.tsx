import { useState } from "react";
import { useMutation, useQuery } from "@apollo/client/react";
import LocalLink from "../LocalLink";
import { refreshCart } from "../storefront/useCustomer";
import { formatMoney } from "../storefront/commerce";
import { CHANGE_PLAN, PLANS, REFILLS, REORDER, SUBSCRIBE, type Plan, type PlanAction, type RefillChoice } from "./documents";
import { localTime } from "./presentation";
import { Empty, ItemTitle, Loading, Retry, useAccountText, useAction } from "./shared";

type Refresh = { reload: () => Promise<unknown> };

function Schedule({ plan, reload }: Refresh & { plan: Plan }) {
  const { t, text, locale } = useAccountText();
  const [change] = useMutation(CHANGE_PLAN, { fetchPolicy: "no-cache" });
  const { run, feedback, pending } = useAction();
  function edit(action: PlanAction) {
    const { id, revision } = plan;
    void run(() => change({ variables: { id, revision, action } }), t("حُدّث موعدك.", "Schedule updated."), reload);
  }
  return <section className="ac-item">
    <div className="ac-row"><ItemTitle item={plan} />
      <span className="ac-tag">{t("كل", "Every")} {plan.intervalDays} {t("يومًا", "days")}</span>
    </div>
    <p>{t("الإضافة التالية إلى السلة", "Next addition to your bag")} · <bdi>{localTime(plan.nextAt, locale)}</bdi></p>
    {plan.lastResult === "IN_CART" && <LocalLink href="/page/account/cart" className="ac-link">{text("viewBag")}</LocalLink>}
    {plan.lastResult === "UNAVAILABLE" && <p>{t("تعذّرت الإضافة في الموعد السابق. راجع التوفر والسلة.", "Last refill unavailable. Check stock and your bag.")}</p>}
    <div className="ac-controls">
      <button className="ac-secondary" disabled={pending} onClick={() => edit("SKIP")}>{t("تخطّي الشحنة", "Skip next")}</button>
      <button className="ac-secondary" disabled={pending} onClick={() => edit("DEFER")}>{t("تأجيل ٧ أيام", "Defer 7 days")}</button>
      <details>
        <summary>{t("إلغاء الاشتراك", "Cancel plan")}</summary>
        <button className="ac-link" disabled={pending} onClick={() => edit("CANCEL")}>{t("تأكيد الإلغاء", "Confirm cancellation")}</button>
      </details>
    </div>
    {feedback}
  </section>;
}

function Consumable({ item, orderId, subscribed, reload }: Refresh & {
  item: RefillChoice; orderId: string; subscribed: boolean;
}) {
  const { text, locale, t } = useAccountText();
  const [days, setDays] = useState(30);
  const [added, setAdded] = useState(false);
  const [reorder] = useMutation(REORDER, { fetchPolicy: "no-cache" });
  const [subscribe] = useMutation(SUBSCRIBE, { fetchPolicy: "no-cache" });
  const { run, feedback, pending } = useAction();
  const selection = { orderId, lineId: item.lineId };
  return <section className="ac-item">
    <div className="ac-row"><ItemTitle item={item} />
      <strong><bdi>{formatMoney(item.unitAmountMinor * item.quantity / 100, locale, "USD")}</bdi></strong>
    </div>
    {!item.available ? <p>{text("soldOut")}</p> : <div className="ac-controls">
      {added ? <LocalLink className="ac-primary" href="/page/account/cart">{text("viewBag")}</LocalLink> :
        <button className="ac-primary" disabled={pending} onClick={() => void run(async () => {
          await reorder({ variables: selection });
          refreshCart();
          setAdded(true);
        }, text("added"))}>{t("اطلب مجددًا", "Order again")}</button>}
      {!subscribed && <>
        <select value={days} aria-label={t("دورية التكرار", "Frequency")} onChange={event => setDays(Number(event.target.value))}>
          {[14, 30, 60, 90].map(value => <option value={value} key={value}>{t("كل", "Every")} {value} {t("يومًا", "days")}</option>)}
        </select>
        <button className="ac-secondary" disabled={pending} onClick={() => void run(
          () => subscribe({ variables: { ...selection, intervalDays: days } }),
          t("تم تفعيل الاشتراك.", "Plan started."), reload,
        )}>{t("اشترك", "Subscribe")}</button>
      </>}
    </div>}
    {feedback}
  </section>;
}

export default function Subscriptions({ orderId }: { orderId: string }) {
  const { t } = useAccountText();
  const plans = useQuery(PLANS, { fetchPolicy: "no-cache", notifyOnNetworkStatusChange: false });
  const choices = useQuery(REFILLS, { variables: { orderId }, fetchPolicy: "no-cache" });
  if (plans.error || choices.error) return <Retry retry={() => Promise.all([plans.refetch(), choices.refetch()])} />;
  if (!plans.data || !choices.data) return <Loading />;
  const active = plans.data.replenishmentPlans;
  return <>
    <h2>{t("اطلب مجددًا", "Order again")}</h2>
    <p>{t("نضيف المنتجات الدورية إلى السلّة بسعرها الحالي في كل موعد. راجع السلّة وأكّد الدفع قبل شحن كل طلب.",
      "Scheduled items are added to your bag at the current price. Review and pay for each order before dispatch.")}</p>
    {choices.data.replenishmentOptions.length === 0 && <Empty>
      {t("لا توجد منتجات استهلاكية مؤهّلة في هذا الطلب.", "No eligible consumables in this order.")}
    </Empty>}
    {choices.data.replenishmentOptions.map(item => <Consumable key={item.lineId} item={item} orderId={orderId}
      reload={plans.refetch} subscribed={active.some(plan =>
        plan.productId === item.productId && plan.size === item.size && plan.color === item.color)} />)}
    <h2 className="ac-subheading">{t("اشتراكاتي", "My plans")} · {active.length}</h2>
    {active.map(plan => <Schedule key={plan.id} plan={plan} reload={plans.refetch} />)}
  </>;
}
