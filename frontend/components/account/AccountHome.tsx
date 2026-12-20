import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import type { Customer } from "../../GraphQL/Mutations/authMutations";
import type { Purchases } from "../../../API/Domain/account";
import LocalLink from "../LocalLink";
import { copyFor, type Copy } from "../gulf/presentation";
import { useExperience } from "../storefront/Experience";
import { orderDate, statusText } from "../storefront/OrderSummary";
import { formatMoney } from "../storefront/commerce";
import useStoreText from "../storefront/useStoreText";
import { accountClient, type AccountClient } from "./client";
import { Acknowledge, Receipt, Warranty, type PurchaseProps } from "./PurchaseActions";
import Subscriptions from "./Subscriptions";
import css from "./account.module.css";

const PasskeySettings = dynamic(() => import("../storefront/PasskeySettings"));
const GulfJourney = dynamic(() => import("../gulf/GulfJourney"));
const profile = "/page/account/profile";

function PurchaseDetail(props: PurchaseProps) {
  const { t, purchase, client } = props;
  const { locale, text } = useStoreText();
  return <article className={css.detail}>
    <LocalLink href={profile}>{t("All purchases", "جميع المشتريات")}</LocalLink>
    <Acknowledge {...props} />
    <Receipt purchase={purchase} t={t} />
    {purchase.gulf && <GulfJourney key={purchase.id} orderId={purchase.id} locale={locale} />}
    {purchase.items.some(line => line.id) && <details className={css.dates}>
      <summary>{t("Warranty dates", "تواريخ الضمان")}</summary>
      <p className={css.note}>{t("Copy the expiry from each warranty certificate. Clear a date and save to remove it. These notes do not change coverage.",
        "سجّل تاريخ الانتهاء من شهادة كل قطعة. امسح التاريخ واحفظ لحذفه. هذه الملاحظات لا تغيّر التغطية.")}</p>
      {purchase.items.map((line, index) => <Warranty key={line.id ?? index}
        orderId={purchase.id} client={client} line={line} t={t} />)}
    </details>}
    <LocalLink href={`/page/order-success?order_id=${purchase.id}`}>{text("viewOrder")}</LocalLink>
  </article>;
}

type Navigation = { order?: string; before?: string };

function History({ client, order, before, t }: Navigation & { client: AccountClient; t: Copy }) {
  const { text, locale } = useStoreText();
  const { track } = useExperience();
  const [results, setResults] = useState<Purchases>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    void client.purchases(controller.signal, order, before).then(page => {
      if (!controller.signal.aborted) setResults(page);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [client, order, before, retry]);

  if (failed) return <div role="alert">
    <p>{t("We couldn’t load your purchase records.", "تعذّر تحميل سجل المشتريات.")}</p>
    <button className={css.action} type="button" onClick={() => setRetry(value => value + 1)}>{text("retry")}</button>
  </div>;
  if (!results) return <p role="status">{t("Loading your purchases…", "جارٍ تحميل مشترياتك…")}</p>;
  if (order) {
    const selected = results.purchases.find(item => item.id === order);
    return selected ? <PurchaseDetail purchase={selected} t={t} client={client} /> :
      <p role="status">{text("orderNotFound")} <LocalLink href={profile}>{text("account")}</LocalLink></p>;
  }
  return <>
    <p className={css.note}>{t("Open a paid order to print an invoice, check return options or record warranty dates.",
      "افتح طلبًا مدفوعًا لطباعة الفاتورة أو مراجعة خيارات الإرجاع أو تسجيل تواريخ الضمان.")}</p>
    {!results.purchases.length && <p>{t("No purchases on this page.", "لا توجد مشتريات في هذه الصفحة.")}</p>}
    {results.purchases.map(purchase => <LocalLink key={purchase.id} className={css.row}
      href={`${profile}?purchase=${purchase.id}`} onClick={() => track("notice_action")}>
      <span>
        <small>{orderDate(purchase.createdAt, locale)} · <bdi>{purchase.id.slice(-8)}</bdi></small>
        <strong><bdi>{purchase.items[0]?.title || text("viewOrder")}</bdi></strong>
        <small>{statusText(purchase.orderStatus, text)} · {statusText(purchase.paymentStatus, text)}</small>
        {purchase.returnStatus && <span className={css.tag}>{purchase.returnStatus === "APPROVED"
          ? t("Review return instructions", "راجع تعليمات الإرجاع") : t("View return", "عرض الإرجاع")}</span>}
      </span>
      <bdi>{formatMoney(purchase.total, locale, purchase.currency)}</bdi>
    </LocalLink>)}
    <nav className={css.links} aria-label={t("Purchase history", "سجل المشتريات")}>
      {before && <LocalLink href={profile}>{t("Most recent", "الأحدث")}</LocalLink>}
      {results.next && <LocalLink href={`${profile}?before=${results.next}`}>{t("Older purchases", "مشتريات أقدم")}</LocalLink>}
    </nav>
  </>;
}

export default function AccountHome({ customer, order, before }: Navigation & { customer: Customer }) {
  const { text, locale } = useStoreText();
  const t = copyFor(locale);
  const { track } = useExperience();
  const client = useMemo(() => accountClient(customer.id), [customer.id]);
  useEffect(() => { track("account_view"); }, [track]);
  return <div className={css.home}>
    <header className={css.hero}>
      <div>
        <p className={css.kicker}>HIGHSTYLE</p>
        <h1>{text("account")}</h1>
        <bdi>{customer.firstname} {customer.lastname}</bdi> · <bdi>{customer.email}</bdi>
      </div>
      <nav className={css.links} aria-label={text("account")}>
        <LocalLink href="/page/account/orders">{text("orders")}</LocalLink>
        <LocalLink href="/page/account/wishlist">{text("wishlist")}</LocalLink>
      </nav>
    </header>
    <div className={css.grid}>
      <section className={css.panel}>
        <h2>{t("Invoices, returns & warranties", "الفواتير والمرتجعات والضمانات")}</h2>
        <History key={order || before || "recent"} client={client} t={t} order={order} before={before} />
      </section>
      <aside className={css.side}>
        <Subscriptions client={client} t={t} />
        <section className={css.panel}>
          <h2>{t("Sign-in & recovery", "الدخول واستعادة الحساب")}</h2>
          <PasskeySettings />
          <LocalLink href="/page/account/forget-pwd">{text("forgot")}</LocalLink>
        </section>
      </aside>
    </div>
  </div>;
}
