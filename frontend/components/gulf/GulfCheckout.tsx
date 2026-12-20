import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@apollo/client/react";
import { useRouter } from "next/router";
import Link from "next/link";
import useRecovery from "../storefront/useRecovery";
import { checkoutDestination, formatMoney } from "../storefront/commerce";
import { validId } from "../storefront/checkoutRecovery";
import useCustomer from "../storefront/useCustomer";
import { QUOTES, START, type Delivery, type Item, type Quote } from "./operations";
import { canPay, copyFor, nextAttempt, paymentOptions, paymentSelection, tapDestination, type Copy, type Country } from "./presentation";
import { useExperience } from "../storefront/Experience";
import { paymentMessage, readDestination } from "../storefront/checkoutContext";
import useCheckoutContext from "../storefront/useCheckoutContext";
import styles from "../storefront/checkout.module.css";
import css from "./gulf.module.css";
import { prefixes } from "../../../API/shared/catalogMoney.ts";
const checkoutEnabled = process.env.NEXT_PUBLIC_CHECKOUT_ENABLED === "true";

function DeliveryFields({ t, country, initial }: { t: Copy; country: Country; initial?: Partial<Delivery> }) {
  const prefix = prefixes[country];
  return <fieldset className={css.fields}>
    <legend>{t("Delivery address", "عنوان التوصيل")}</legend>
    <label>{t("First name", "الاسم الأول")}<input name="firstName" defaultValue={initial?.firstName} required autoComplete="given-name" maxLength={60} /></label>
    <label>{t("Last name", "اسم العائلة")}<input name="lastName" defaultValue={initial?.lastName} required autoComplete="family-name" maxLength={60} /></label>
    <label className={css.full}>{t("Mobile with country code", "الجوال مع رمز الدولة")}
      <input type="tel" name="phone" defaultValue={initial?.phone} required dir="ltr" autoComplete="tel" placeholder={prefix + "…"}
        pattern={`\\${prefix}[0-9]{7,10}`} title={t(`Enter ${prefix} then 7–10 digits`, `اكتب ${prefix} ثم من ٧ إلى ١٠ أرقام`)} />
    </label>
    <label className={css.full}>{t("Street, building and unit", "الشارع والمبنى والوحدة")}
      <input name="street" defaultValue={initial?.street} autoComplete="street-address" required maxLength={150} />
    </label>
    <label>{t("City", "المدينة")}<input name="city" defaultValue={initial?.city} autoComplete="address-level2" required maxLength={70} /></label>
    <label>{t("Region", "المنطقة")}<input name="state" defaultValue={initial?.state} autoComplete="address-level1" required maxLength={70} /></label>
    <label>{t("Postal code", "الرمز البريدي")}
      <input name="postalCode" defaultValue={initial?.postalCode} autoComplete="postal-code" dir="ltr" required
        pattern={country === "SA" ? "[0-9]{5}" : "(?=.*[A-Za-z0-9])[A-Za-z0-9 \\-]{1,12}"} maxLength={country === "SA" ? 5 : 12} />
    </label>
    {country === "SA" && <label>{t("Saudi short address", "العنوان الوطني المختصر")}
      <input name="shortAddress" defaultValue={initial?.shortAddress} required dir="ltr" placeholder="ABCD1234" maxLength={8}
        pattern="[A-Za-z]{4}[0-9]{4}" aria-describedby="short-hint" />
      <small id="short-hint">{t("4 Latin letters then 4 digits", "٤ أحرف إنجليزية ثم ٤ أرقام")}</small>
    </label>}
  </fieldset>;
}

function deliveryFrom(data: FormData, country: Country): Delivery {
  const read = (field: keyof Delivery) => String(data.get(field) ?? "").trim();
  return {
    firstName: read("firstName"), lastName: read("lastName"), phone: read("phone"), street: read("street"),
    city: read("city"), state: read("state"), postalCode: read("postalCode"),
    ...(country === "SA" && { shortAddress: read("shortAddress").toUpperCase() }),
  };
}

function Amounts({ quote, locale, quantity }: { quote: Quote; locale: string; quantity: number }) {
  const t = copyFor(locale);
  const money = (minor: number) => <bdi>{formatMoney(minor / quote.scale, locale, quote.currency)}</bdi>;
  const prepaid = quote.terms === "DDP";
  return <div className={css.breakdown} aria-live="polite">
    <dl>
      <div><dt>{t("Items", "القطع")}</dt><dd>{money(quote.unitMinor * quantity)}</dd></div>
      <div><dt>{t("Shipping from Europe", "الشحن من أوروبا")}</dt><dd>{money(quote.shippingMinor)}</dd></div>
      <div><dt>{prepaid ? t("Tax", "الضريبة") : t("Est. tax on arrival", "الضريبة المتوقعة عند الوصول")}</dt><dd>{money(quote.taxMinor)}</dd></div>
      <div><dt>{prepaid ? t("Duty", "الجمارك") : t("Est. duty on arrival", "الجمارك المتوقعة عند الوصول")}</dt><dd>{money(quote.dutyMinor)}</dd></div>
      <div><dt>{t("Order total", "إجمالي الطلب")}</dt><dd>{money(quote.totalMinor)}</dd></div>
    </dl>
    <p>{prepaid ? t("DDP · Taxes and duties included.", "DDP · يشمل السعر الضرائب والجمارك.")
      : t("DAP · Customs may collect tax, duty and handling charges at delivery. Estimates are excluded from today's total.",
        "DAP · قد تُحصّل الضرائب والجمارك ورسوم التخليص عند التسليم. المبالغ التقديرية غير مشمولة في إجمالي اليوم.")}</p>
    {quote.customsNote && <p dir="auto">{quote.customsNote}</p>}
  </div>;
}

function PaymentMethods({ methods, t, previous }: { methods: string[]; t: Copy; previous?: string }) {
  const { enabled } = useExperience();
  const names: Record<string, string> = {
    CARD: t("Payment cards", "البطاقات المصرفية"),
    APPLE_PAY: t("Apple Pay on eligible devices", "Apple Pay على الأجهزة المؤهلة"),
    MADA: t("Mada", "مدى"), KNET: t("KNET", "كي نت"), BENEFIT: t("Benefit", "بنفت"),
    OMANNET: t("OmanNet", "عُمان نت"), STC_PAY: "STC Pay",
    TABBY: t("Pay in instalments with Tabby", "التقسيط مع تابي"),
    TAMARA: t("Pay in instalments with Tamara", "التقسيط مع تمارا"),
  };
  const { standard, deferred } = paymentOptions(methods);
  const remembered = deferred.find(method => method === previous);
  const [selection, setSelection] = useState<string | undefined>(remembered ?? (standard.length ? "" : undefined));
  const hosted = enabled ? [...standard].sort((a, b) => Number(a === "CARD") - Number(b === "CARD")) : standard;
  const title = enabled ? <span className={styles.networks}>
    {hosted.map(method => <bdi key={method}>{names[method]}</bdi>)}
    <small>{t("Choose your card or wallet on the secure payment page.", "اختر بطاقتك أو محفظتك في صفحة الدفع الآمنة.")}</small>
  </span> : standard.map(method => names[method]).join(" · ");
  if (!deferred.length) return <strong>{title}</strong>;
  return <fieldset className={css.options}>
    <legend>{t("Payment method", "طريقة الدفع")}</legend>
    {standard.length > 0 && <label>
      <input type="radio" name="paymentMethod" value="" checked={selection === ""} onChange={() => setSelection("")} required />
      <span>{title}</span>
    </label>}
    {deferred.map(method => <label key={method}>
      <input type="radio" name="paymentMethod" value={method} checked={selection === method} onChange={() => setSelection(method)} required />
      <span>{names[method]} {previous === method && <small>· {t("Used last time", "استُخدم آخر مرة")}</small>}</span>
    </label>)}
    {remembered && selection === remembered && <label>
      <input type="checkbox" required />
      <span>{t("Use my previous instalment provider for this order.", "أوافق على استخدام مزوّد التقسيط السابق لهذا الطلب.")}</span>
    </label>}
    <p>{t("Instalments require provider approval. Review the repayment schedule and fees on the provider’s page before confirming.",
      "يخضع التقسيط لموافقة المزوّد. راجع مواعيد الأقساط والرسوم في صفحة المزوّد قبل التأكيد.")}</p>
  </fieldset>;
}

function Payment({ customerId, item, country, locale, quantity, quote, busy, setBusy }: {
  busy: boolean; setBusy: (busy: boolean) => void;
  customerId: string; item: Item; country: Country; locale: string; quantity: number; quote: Quote | null;
}) {
  const router = useRouter();
  const [start] = useMutation(START);
  const { enabled, track } = useExperience();
  const { customer } = useCustomer();
  const [error, setError] = useState("");
  const [useSaved, setUseSaved] = useState(true);
  const inFlight = useRef(false);
  const attempt = useRef<ReturnType<typeof nextAttempt> | null>(null);
  const recovery = useRecovery(customerId);
  const context = useCheckoutContext(customerId, enabled && !recovery.blocked ? "last?country=" + country : null);
  const saved = readDestination(context.data, country);
  const profile = { firstName: customer?.firstname ?? "", lastName: customer?.lastname ?? "" };
  const t = copyFor(locale);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || recovery.blocked || !checkoutEnabled || !quote?.payable) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const data = new FormData(event.currentTarget);
      track("checkout_start");
      const details = {
        productId: item.id, country, quantity, locale, quoteKey: quote.key,
        ...deliveryFrom(data, country), ...paymentSelection(quote.methods, data.get("paymentMethod")),
      };
      attempt.current = nextAttempt(attempt.current, JSON.stringify(details));
      const result = await start({ variables: { input: { ...details, requestKey: attempt.current.key } } });
      const confirmation = result.data?.startGulfCheckout;
      const orderId = confirmation?.order;
      const url = confirmation?.paymentIntentClientSecret;
      if (!validId(orderId)) throw new Error("Checkout unavailable");
      if (url === null) {
        await router.replace("/" + locale + "/page/order-success?order_id=" + orderId);
        return;
      }
      const destination = checkoutDestination(url) || tapDestination(url, process.env.NEXT_PUBLIC_TAP_CHECKOUT_HOST);
      if (!destination) throw new Error("Checkout unavailable");
      await recovery.persist(orderId);
      window.location.assign(destination);
    } catch (reason) {
      track("checkout_error");
      setError(paymentMessage(reason, t));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (recovery.checking) return <p role="status">{t("Checking reservations…", "جارٍ التحقق من الحجوزات…")}</p>;
  if (recovery.orderId) return <Link className="hs-button" href={`/${locale}/page/account/cart?checkout_order=${recovery.orderId}`}>
    {t("Review previous checkout first", "راجع عملية الدفع السابقة أولًا")}</Link>;
  if (context.loading) return <p role="status">{t("Checking previous delivery details…", "جارٍ التحقّق من بيانات التوصيل السابقة…")}</p>;
  const methods = quote && <PaymentMethods key={quote.key} methods={quote.methods} t={t} previous={saved?.paymentMethod} />;
  return <form className={css.stack} onSubmit={submit} method="post" aria-busy={busy} hidden={!quote?.payable}>
    {enabled && saved && <div className={styles.saved}>
      <span role="status">{useSaved
        ? t("Previous delivery address. Edit the fields below.", "عنوان التوصيل السابق. يمكنك تعديل الحقول أدناه.")
        : t("New delivery address", "عنوان توصيل جديد")}</span>
      <button type="button" className="hs-text-button" disabled={busy} onClick={() => setUseSaved(!useSaved)}>
        {useSaved ? t("New address", "عنوان جديد") : t("Use previous address", "استخدم العنوان السابق")}
      </button>
    </div>}
    {context.failed && <p role="status">{t("Enter the delivery address manually.", "أدخل عنوان التوصيل يدويًا.")}</p>}
    <fieldset className={styles.formGroup} disabled={busy}>
      {!enabled && methods}
      <DeliveryFields t={t} country={country} key={useSaved ? "previous" : "new"}
        initial={enabled ? (useSaved && saved ? saved : profile) : undefined} />
      {enabled && methods}
    </fieldset>
    {error && <div className={css.error} role="alert">
      <p>{error}</p>
      <Link className="hs-text-button" href={`/${locale}/page/account/orders`}>{t("Check orders", "راجع الطلبات")}</Link>
    </div>}
    <button className="hs-button hs-button-wide" type="submit" disabled={busy}>
      {busy ? t("Preparing payment…", "جارٍ تحضير الدفع…") : t("Continue to secure payment", "متابعة الدفع الآمن")}
    </button>
  </form>;
}

export default function GulfCheckout({ item, locale, country }: { item: Item; locale: string; country: Country }) {
  const t = copyFor(locale);
  const router = useRouter();
  const session: { ready: boolean; customer: { id: string } | null } = useCustomer();
  const { enabled, track } = useExperience();
  const [busy, setBusy] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [quoteKey, setQuoteKey] = useState("");
  const quotes = useQuery(QUOTES, {
    variables: { productId: item.id, country, quantity }, fetchPolicy: "no-cache", notifyOnNetworkStatusChange: true,
  });
  const choices = quotes.data?.gulfQuotes ?? [];
  const selected = choices.find(option => option.key === quoteKey) ?? choices[0];
  const active = !quotes.error && !quotes.loading && selected && canPay(selected, country) ? selected : null;
  const previous = useRef("");
  useEffect(() => {
    if (!active || active.key === previous.current) return;
    previous.current = active.key;
    track("checkout_quote");
  }, [active, track]);
  return <section className={enabled ? styles.checkout : css.stack} aria-label={t("Checkout", "إتمام الطلب")}>
    <div className={css.row}>
      <label>{t("Quantity", "الكمية")}
        <select disabled={busy} value={quantity} onChange={event => setQuantity(Number(event.target.value))}>
          {Array.from({ length: Math.min(item.availableQuantity, 99) }, (_, index) =>
            <option key={index} value={index + 1}>{index + 1}</option>)}
        </select>
      </label>
      <button className="hs-text-button" disabled={quotes.loading || busy} onClick={() => void quotes.refetch().catch(() => undefined)}>
        {t("Refresh rates", "تحديث الأسعار")}
      </button>
    </div>
    {quotes.loading ? <p role="status" className={css.skeleton}>{t("Checking rates…", "جارٍ التحقق من الأسعار…")}</p>
      : quotes.error || !selected ? <p role="alert" className={css.error}>
        {t("Stock or delivery unavailable for this selection. Refresh rates or choose another piece.", "لا يتوفر المخزون أو الشحن لهذا الاختيار. حدّث الأسعار أو اختر قطعة أخرى.")}
      </p> : <>
        <fieldset className={css.options}>
          <legend>{t("Estimated delivery", "موعد التوصيل المتوقع")}</legend>
          {choices.map(option => <label key={option.key}>
            <input type="radio" name="service" disabled={busy} checked={selected.key === option.key} onChange={() => setQuoteKey(option.key)} />
            <span><bdi>{option.carrier}</bdi> · <bdi>{option.terms}</bdi> · <bdi>{option.daysMin}–{option.daysMax}</bdi> {t("business days", "أيام عمل")}</span>
            <bdi>{formatMoney(option.shippingMinor / option.scale, locale, option.currency)}</bdi>
          </label>)}
        </fieldset>
        <Amounts quote={selected} locale={locale} quantity={quantity} />
        {enabled && <div className={styles.delivery}>
          <div>
            <strong>{t("Estimated delivery", "التوصيل المتوقع")}</strong>
            <p aria-live="polite"><bdi>{selected.carrier} · {selected.daysMin}–{selected.daysMax}</bdi> {t("business days", "أيام عمل")}</p>
          </div>
          <div>
            <Link href={`/${locale}/page/account/orders`} className="hs-text-button" target="_blank" rel="noopener noreferrer">
              {t("Track my orders ↗", "تتبّع طلباتي ↗")}
            </Link>
            <small>{t("Carrier links appear when labels are issued.", "يظهر رابط الناقل عند إصدار البوليصة.")}</small>
          </div>
        </div>}
        {!checkoutEnabled || !active ? <p role="status" className={css.notice}>
          {t("Online payment is unavailable for this destination.", "الدفع الإلكتروني غير متاح حاليًا لهذه الوجهة.")}
        </p> : !session.ready ? <p role="status">{t("Loading…", "جارٍ التحميل…")}</p>
          : !session.customer ? <Link className="hs-button" href={{ pathname: `/${locale}/page/account/login`, query: { returnTo: router.asPath } }}>
            {t("Sign in to continue", "سجّل الدخول للمتابعة")}</Link>
            : null}
      </>}
    {checkoutEnabled && session.ready && session.customer && <Payment
      key={session.customer.id} customerId={session.customer.id} item={item}
      country={country} locale={locale} quantity={quantity} quote={active} busy={busy} setBusy={setBusy} />}
  </section>;
}
