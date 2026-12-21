import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@apollo/client/react";
import { localTime } from "../account/presentation";
import { readReturnDetails, type Reason } from "../account/returnDetails";
import ReturnFields, { reasonLabels } from "../account/ReturnFields";
import { ItemTitle, Loading, Retry, useAccountText, useAction } from "../account/shared";
import { formatMoney } from "../storefront/commerce";
import useVisibleRefresh from "../storefront/useVisibleRefresh";
import Icon from "../storefront/Icon";
import { DispatchOrigin } from "./Dispatch";
import { REQUEST_RETURN, RETURN_HISTORY, type Claim } from "./returnOperations";
import { returnWindow, type ReturnOrder } from "./returns";
import css from "./dispatch.module.css";

type Refresh = () => Promise<unknown>;

function ReturnRecord({ claim }: { claim: Claim }) {
  const { t, text, locale } = useAccountText();
  const labels = reasonLabels((en, ar) => t(ar, en));
  const status = {
    REQUESTED: t("قيد المراجعة", "Under review"),
    REJECTED: t("رُفض الطلب", "Request declined"),
    REFUND_PENDING: t("جارٍ رد المبلغ", "Refund in progress"),
    REFUNDED: t("تم رد المبلغ", "Refunded"),
  };
  return <div className={css.record} role="status">
    <div className="ac-row"><strong>{status[claim.status]}</strong>
      <time dateTime={claim.createdAt}>{localTime(claim.createdAt, locale)}</time>
    </div>
    <div className="ac-row">
      <span>{labels[claim.reason]} · {text("quantity")} × {claim.quantity}</span>
      <span>{t("المبلغ المطلوب", "Amount requested")} <bdi>{formatMoney(claim.refundMinor / 100, locale)}</bdi></span>
    </div>
    {claim.reviewNote && <p dir="auto">{claim.reviewNote}</p>}
    <small>{t("مرجع الإرجاع", "Return reference")} <bdi>{claim.id}</bdi></small>
  </div>;
}

function RequestForm({ order, index, refresh }: { order: ReturnOrder; index: number; refresh: Refresh }) {
  const item = order.products[index];
  const { t, locale } = useAccountText();
  const [reason, setReason] = useState<Reason>("SIZE");
  const [quantity, setQuantity] = useState(item.quantity);
  const [invalid, setInvalid] = useState(false);
  const [request, result] = useMutation(REQUEST_RETURN, { fetchPolicy: "no-cache" });
  const { run, pending, feedback } = useAction();
  const amount = item.unitAmountMinor && Number.isSafeInteger(quantity) && quantity > 0 && quantity <= item.quantity
    ? formatMoney(item.unitAmountMinor * quantity / 100, locale) : "—";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || result.data) return;
    if (returnWindow(order, Date.now()) !== "open") {
      void refresh().catch(() => undefined);
      return;
    }
    const details = readReturnDetails(new FormData(event.currentTarget), reason, item.quantity);
    setInvalid(!details);
    if (!details) return;
    const input = { orderId: order.id, lineIndex: index, ...details };
    void run(() => request({ variables: { input } }), t("تم استلام طلب الإرجاع.", "Return request received."), refresh);
  }

  return <details className={css.request}>
    <summary>{t("طلب إرجاع", "Request a return")}</summary>
    <form method="post" onSubmit={submit} aria-busy={pending}>
      <fieldset disabled={pending || Boolean(result.data)}>
        <ReturnFields css={css} t={(en, ar) => t(ar, en)} reason={reason} invalid={invalid}
          quantity={item.quantity} onQuantity={setQuantity} setReason={next => { setReason(next); setInvalid(false); }} />
        <div className={css.record} role="status">
          <div className="ac-row">
            <span>{t("قيمة الإرجاع عند الموافقة", "Refund if approved")}</span><strong><bdi>{amount}</bdi></strong>
          </div>
        </div>
        <label className="ac-choice">
          <input type="checkbox" required />
          {t("راجعت الكمية. يُسمح بطلب إرجاع واحد فقط لهذا البند.", "I checked the quantity. Only one request is allowed for this line.")}
        </label>
        <button type="submit" className="ac-primary">{t("إرسال للمراجعة", "Submit for review")}</button>
      </fieldset>
      {feedback}
    </form>
  </details>;
}

export default function ReturnPanel({ customerId, orderId, refresh }: {
  customerId: string; orderId: string; refresh: Refresh;
}) {
  const { t, locale, text } = useAccountText();
  const history = useQuery(RETURN_HISTORY, {
    variables: { customerId, orderId }, fetchPolicy: "no-cache", notifyOnNetworkStatusChange: false,
  });
  const { data, error, refetch } = history;
  const order = data?.GetMyOrder?.find(row => row.id === orderId);
  const review = data?.myCjReturns.some(claim => ["REQUESTED", "REFUND_PENDING"].includes(claim.status));
  const pendingDelivery = order && returnWindow(order, Date.now()) === "pendingDelivery";
  useVisibleRefresh(history, Boolean(review || pendingDelivery), 30_000);
  const reload = () => Promise.all([refetch(), refresh()]);
  if (error) return <Retry retry={refetch} />;
  if (!data) return <Loading />;
  if (!order?.isCjSandbox) return <p role="status">{text("orderNotFound")}</p>;
  const state = returnWindow(order, Date.now());
  const hints = {
    pendingDelivery: t("يمكن طلب الإرجاع خلال 14 يومًا من تأكيد التسليم.", "Returns open for 14 days after confirmed delivery."),
    unavailable: t("لا يمكن تقديم طلب جديد حاليًا.", "New requests are unavailable for this order."),
    expired: t("انتهت مهلة طلب الإرجاع.", "The return window has closed."),
    open: t("يمكن تقديم طلب إرجاع حتى", "Request a return by"),
  };
  return <section data-testid="cj-returns">
    <div className="ac-row">
      <h2>{t("الإرجاع", "Returns")}</h2>
      <button className="ac-secondary" onClick={() => void reload().catch(() => undefined)}>
        <Icon name="refresh" size={16} />{text("refresh")}
      </button>
    </div>
    <div className="ac-arrival" role="status">
      <strong>{hints[state]}{" "}{state === "open" && order.cjReturnUntil &&
        <time className={css.deadline} dateTime={order.cjReturnUntil}>{localTime(order.cjReturnUntil, locale)}</time>}</strong>
      <small>{t("هذا اختبار للإرجاع. لا ترسل أي قطعة بالبريد.", "This is a test return. Do not send anything by post.")}</small>
    </div>
    {order.products.map((item, index) => {
      const claim = data.myCjReturns.find(row => row.lineIndex === index);
      return <section className="ac-item" key={index}>
        <ItemTitle item={item} />
        <DispatchOrigin code={item.cjCountryCode} />
        {claim ? <ReturnRecord claim={claim} /> : state === "open" && <RequestForm order={order} index={index} refresh={reload} />}
      </section>;
    })}
  </section>;
}
