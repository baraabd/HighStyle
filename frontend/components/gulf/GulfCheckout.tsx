import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@apollo/client/react";
import { useRouter } from "next/router";
import Link from "next/link";
import useRecovery from "../storefront/useRecovery";
import { checkoutDestination, formatMoney } from "../storefront/commerce";
import { validId } from "../storefront/checkoutRecovery";
import useCustomer from "../storefront/useCustomer";
import AddressFields from "../checkout/AddressFields";
import { emptyAddress, latinDigits, normalizeAddress, type DeliveryAddress } from "../../../API/shared/checkoutAddress.ts";
import { QUOTES, START, type Delivery, type Item, type Quote } from "./operations";
import { canPay, copyFor, nextAttempt, paymentOptions, paymentSelection, tapDestination, type Copy, type Country } from "./presentation";
import css from "./gulf.module.css";

import { prefixes } from "../../../API/shared/catalogMoney.ts";
const checkoutEnabled = process.env.NEXT_PUBLIC_CHECKOUT_ENABLED === "true";

function DeliveryFields({ locale, country }: { locale: string; country: Country }) {
  const t = copyFor(locale);
  const [address, setAddress] = useState<DeliveryAddress>({ ...emptyAddress, country });
  const prefix = prefixes[country];
  return <fieldset className={css.fields}>
    <legend>{t("Delivery address", "عنوان التوصيل")}</legend>
    <label>{t("First name", "الاسم الأول")}<input name="firstName" required autoComplete="given-name" maxLength={60} /></label>
    <label>{t("Last name", "اسم العائلة")}<input name="lastName" required autoComplete="family-name" maxLength={60} /></label>
    <label className={css.full}>{t("Mobile with country code", "الجوال مع رمز الدولة")}
      <input type="tel" name="phone" required dir="ltr" autoComplete="tel" placeholder={prefix + "…"}
        pattern={`\\${prefix}[0-9]{7,10}`} title={t(`Enter ${prefix} then 7–10 digits`, `اكتب ${prefix} ثم من ٧ إلى ١٠ أرقام`)} />
    </label>
    <AddressFields value={address} onChange={setAddress} locale={locale} gulf />
    {country === "SA" && <label>{t("Saudi short address", "العنوان الوطني المختصر")}
      <input name="shortAddress" required dir="ltr" placeholder="ABCD1234" maxLength={8}
        pattern="[A-Za-z]{4}[0-9٠-٩۰-۹０-９]{4}" aria-describedby="short-hint" />
      <small id="short-hint">{t("4 Latin letters then 4 digits", "٤ أحرف إنجليزية ثم ٤ أرقام")}</small>
    </label>}
  </fieldset>;
}

function deliveryFrom(data: FormData, country: Country): Delivery {
  const read = (field: keyof Delivery | "unit") => String(data.get(field) ?? "").trim();
  const address = normalizeAddress({ country, street: read("street"), city: read("city"), state: read("state"),
    postalCode: read("postalCode"), unit: read("unit") });
  // The supplier reserves address_2 for the Saudi short address.
  const street = address.unit ? address.street + ", #" + address.unit : address.street;
  return {
    firstName: read("firstName"), lastName: read("lastName"), phone: read("phone"), street,
    city: address.city, state: address.state, postalCode: address.postalCode,
    ...(country === "SA" && { shortAddress: latinDigits(read("shortAddress")).toUpperCase() }),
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

function PaymentMethods({ methods, t }: { methods: string[]; t: Copy }) {
  const names: Record<string, string> = {
    CARD: t("Payment cards", "البطاقات المصرفية"),
    APPLE_PAY: t("Apple Pay on eligible devices", "Apple Pay على الأجهزة المؤهلة"),
    MADA: t("Mada", "مدى"), KNET: t("KNET", "كي نت"), BENEFIT: t("Benefit", "بنفت"),
    OMANNET: t("OmanNet", "عُمان نت"), STC_PAY: "STC Pay",
    TABBY: t("Pay in instalments with Tabby", "التقسيط مع تابي"),
    TAMARA: t("Pay in instalments with Tamara", "التقسيط مع تمارا"),
  };
  const { standard, deferred } = paymentOptions(methods);
  const title = standard.map(method => names[method]).join(" · ");
  if (!deferred.length) return <strong>{title}</strong>;
  return <fieldset className={css.options}>
    <legend>{t("Payment method", "طريقة الدفع")}</legend>
    {standard.length > 0 && <label>
      <input type="radio" name="paymentMethod" value="" defaultChecked required />
      <span>{title}</span>
    </label>}
    {deferred.map(method => <label key={method}>
      <input type="radio" name="paymentMethod" value={method} required />
      <span>{names[method]}</span>
    </label>)}
    <p>{t("Instalments require provider approval. Review the repayment schedule and fees on the provider’s page before confirming.",
      "يخضع التقسيط لموافقة المزوّد. راجع مواعيد الأقساط والرسوم في صفحة المزوّد قبل التأكيد.")}</p>
  </fieldset>;
}

function Payment({ customerId, item, country, locale, quantity, quote }: {
  customerId: string; item: Item; country: Country; locale: string; quantity: number; quote: Quote | null;
}) {
  const router = useRouter();
  const [start] = useMutation(START);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const attempt = useRef<ReturnType<typeof nextAttempt> | null>(null);
  const recovery = useRecovery(customerId);
  const t = copyFor(locale);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || recovery.blocked || !checkoutEnabled || !quote?.payable) return;
    inFlight.current = true;
    setBusy(true);
    setError(false);
    try {
      const data = new FormData(event.currentTarget);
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
    } catch {
      setError(true);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (recovery.checking) return <p role="status">{t("Checking reservations…", "جارٍ التحقق من الحجوزات…")}</p>;
  if (recovery.orderId) return <Link className="hs-button" href={`/${locale}/page/account/cart?checkout_order=${recovery.orderId}`}>
    {t("Review previous checkout first", "راجع عملية الدفع السابقة أولًا")}</Link>;
  return <form className={css.stack} onSubmit={submit} method="post" aria-busy={busy} hidden={!quote?.payable}>
    {quote && <PaymentMethods key={quote.key} methods={quote.methods} t={t} />}
    <DeliveryFields key={country} locale={locale} country={country} />
    {error && <p className={css.error} role="alert">{t("Checkout could not start. Check your orders and refresh the quote before retrying.",
      "تعذّر بدء الدفع. تحقّق من طلباتك وحدّث عرض الشحن قبل المحاولة مجددًا.")}</p>}
    <button className="hs-button hs-button-wide" type="submit" disabled={busy}>
      {busy ? t("Preparing payment…", "جارٍ تحضير الدفع…") : t("Continue to secure payment", "متابعة الدفع الآمن")}
    </button>
  </form>;
}

export default function GulfCheckout({ item, locale, country }: { item: Item; locale: string; country: Country }) {
  const t = copyFor(locale);
  const router = useRouter();
  const session = useCustomer();
  const [quantity, setQuantity] = useState(1);
  const [quoteKey, setQuoteKey] = useState("");
  const quotes = useQuery(QUOTES, {
    variables: { productId: item.id, country, quantity }, fetchPolicy: "no-cache", notifyOnNetworkStatusChange: true,
  });
  const choices = quotes.data?.gulfQuotes ?? [];
  const selected = choices.find(option => option.key === quoteKey) ?? choices[0];
  const active = !quotes.error && !quotes.loading && selected && canPay(selected, country) ? selected : null;
  return <>
    <div className={css.row}>
      <label>{t("Quantity", "الكمية")}
        <select value={quantity} onChange={event => setQuantity(Number(event.target.value))}>
          {Array.from({ length: Math.min(item.availableQuantity, 99) }, (_, index) =>
            <option key={index} value={index + 1}>{index + 1}</option>)}
        </select>
      </label>
      <button className="hs-text-button" disabled={quotes.loading} onClick={() => void quotes.refetch().catch(() => undefined)}>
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
            <input type="radio" name="service" checked={selected.key === option.key} onChange={() => setQuoteKey(option.key)} />
            <span><bdi>{option.carrier}</bdi> · <bdi>{option.terms}</bdi> · <bdi>{option.daysMin}–{option.daysMax}</bdi> {t("business days", "أيام عمل")}</span>
            <bdi>{formatMoney(option.shippingMinor / option.scale, locale, option.currency)}</bdi>
          </label>)}
        </fieldset>
        <Amounts quote={selected} locale={locale} quantity={quantity} />
        {!checkoutEnabled || !active ? <p role="status" className={css.notice}>
          {t("Online payment is unavailable for this destination.", "الدفع الإلكتروني غير متاح حاليًا لهذه الوجهة.")}
        </p> : !session.ready ? <p role="status">{t("Loading…", "جارٍ التحميل…")}</p>
          : !session.customer || session.customer.isGuest ? <Link className="hs-button" href={{ pathname: `/${locale}/page/account/login`, query: { returnTo: router.asPath } }}>
            {t("Sign in to continue", "سجّل الدخول للمتابعة")}</Link>
            : null}
      </>}
    {checkoutEnabled && session.ready && session.customer && !session.customer.isGuest && <Payment
      key={session.customer.id} customerId={session.customer.id} item={item}
      country={country} locale={locale} quantity={quantity} quote={active} />}
  </>;
}
