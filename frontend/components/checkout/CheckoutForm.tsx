import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { gql, type TypedDocumentNode } from "@apollo/client";
import { useQuery } from "@apollo/client/react";
import { isRecord } from "../../../shared/record.ts";
import { addressFields, emptyAddress, isValidAddress, normalizeAddress, type DeliveryAddress } from "../../../API/shared/checkoutAddress.ts";
import type { Customer } from "../../GraphQL/Mutations/authMutations";
import type { CheckoutDetails } from "../../GraphQL/Mutations/orderMutations";
import useStoreText from "../storefront/useStoreText";
import { formatMoney } from "../storefront/commerce";
import Icon from "../storefront/Icon";
import { destination, type Dispatch } from "../dispatch/policy";
import TestDestination from "../dispatch/TestDestination";
import AddressFields from "./AddressFields";
import { creditInCents, destinationCurrency, maximumCredit, type Rate } from "./tender";
import css from "./checkout.module.css";

const OPTIONS: TypedDocumentNode<{ checkoutRates: Rate[]; walletBalanceMinor?: number }, { member: boolean }> = gql`
  query CheckoutOptions($member: Boolean!) {
    checkoutRates { currency perUsd asOf }
    walletBalanceMinor @include(if: $member)
  }
`;

function savedDelivery(customerId: string): DeliveryAddress {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem("highstyle:delivery") ?? "null");
    if (isRecord(saved) && saved.customerId === customerId && isRecord(saved.address)) {
      const address = { ...emptyAddress };
      for (const field of addressFields) {
        const value = saved.address[field];
        if (typeof value === "string") address[field] = value.slice(0, 200);
      }
      return address;
    }
  } catch { /* Storage is optional. */ }
  return emptyAddress;
}

type Props = {
  dispatch: Dispatch;
  customer: Customer;
  total: number;
  count: number;
  busy: boolean;
  disabled: boolean;
  enabled: boolean;
  onCheckout: (details: CheckoutDetails) => Promise<void>;
  children: ReactNode;
  error: string;
};

function checkoutCopy(locale: string) {
  return (en: string, ar: string, sv: string) => locale === "ar" ? ar : locale === "sv" ? sv : en;
}

export default function CheckoutForm({ dispatch, customer, total, count, busy, disabled, enabled, onCheckout, children, error }: Props) {
  const { text, locale } = useStoreText();
  const t = checkoutCopy(locale);
  const guest = Boolean(customer.isGuest);
  const sandbox = dispatch.kind === "sandbox";
  const allowWallet = !guest && dispatch.kind === "regular";
  const options = useQuery(OPTIONS, { variables: { member: allowWallet }, fetchPolicy: "no-cache" });
  const [address, setAddress] = useState(() => sandbox ? emptyAddress : savedDelivery(customer.id));
  const [email, setEmail] = useState(customer.email);
  const [recipientFirst, setFirst] = useState("");
  const [recipientLast, setLast] = useState("");
  const [credit, setCredit] = useState("");
  const totalMinor = Math.round(total * 100);
  const balance = allowWallet ? options.data?.walletBalanceMinor ?? 0 : 0;
  const limit = maximumCredit(totalMinor, balance);
  const wallet = allowWallet ? creditInCents(credit, limit) : 0;
  const card = totalMinor - (wallet ?? 0);
  const currency = destinationCurrency(address.country, locale);
  const rate = options.data?.checkoutRates.find(row => row.currency === currency);
  const usd = (minor: number) => <bdi>{formatMoney(minor / 100, locale)}</bdi>;
  useEffect(() => {
    if (dispatch.kind !== "regular") return;
    try { sessionStorage.setItem("highstyle:delivery", JSON.stringify({ customerId: customer.id, address })); }
    catch { /* The form works with storage disabled. */ }
  }, [address, customer.id, dispatch.kind]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sandbox && !destination(address.country)) return;
    if (disabled || !enabled || !isValidAddress(address) || wallet === null || card < 50) return;
    void onCheckout({
      shippingAddress: normalizeAddress(address), walletMinor: wallet, expectedTotalMinor: totalMinor,
      ...(guest && { guestEmail: (customer.email || email).trim(), recipientFirst, recipientLast }),
    });
  }

  return <form data-testid="cart-checkout" className={css.layout} onSubmit={submit} method="post" aria-busy={busy}>
    <div className={css.sections}>
      <section className={css.panel}>
        <h2><span>01</span>{text("bag")} ({count})</h2>
        {children}
      </section>
      <section className={css.panel}>
        <h2><span>02</span>{t("Contact & delivery", "التواصل والتوصيل", "Kontakt och leverans")}</h2>
        {guest ? <div className={css.contact}>
          <div className={css.tag}>{t("Guest checkout", "شراء كضيف", "Handla som gäst")}</div>
          <p>{t("Your receipt arrives by email. You can create an account after payment.",
            "سنرسل الإيصال إلى بريدك. يمكنك إنشاء حساب بعد الدفع.", "Du får kvittot via e-post. Skapa ett konto efter betalningen om du vill.")}</p>
          <div className={css.recipient}>
            <label>{text("firstName")}
              <input name="recipientFirst" autoComplete="given-name" maxLength={60} required disabled={busy}
                dir="auto" value={recipientFirst} onChange={event => setFirst(event.target.value)} />
            </label>
            <label>{text("lastName")}
              <input name="recipientLast" autoComplete="family-name" maxLength={60} required disabled={busy}
                dir="auto" value={recipientLast} onChange={event => setLast(event.target.value)} />
            </label>
          </div>
          <label>{text("email")}
            <input name="email" type="email" dir="ltr" autoComplete="email" inputMode="email" maxLength={254}
              required readOnly={Boolean(customer.email)} disabled={busy} value={customer.email || email}
              onChange={event => setEmail(event.target.value)} />
          </label>
        </div> : <p className={css.member}><Icon name="user" size={18} /><bdi>{customer.email}</bdi></p>}
        {sandbox ? <TestDestination address={address} change={setAddress} disabled={busy} /> :
          <AddressFields value={address} onChange={setAddress} locale={locale} disabled={busy} />}
      </section>
      <section className={css.panel}>
        <h2><span>03</span>{text("payment")}</h2>
        <div className={css.method}>
          <Icon name="lock" /><div><strong>{t("Payment card", "بطاقة مصرفية", "Betalkort")}</strong><p>{text("detailsSafe")}</p></div>
          {wallet !== null && usd(card)}
        </div>
        {allowWallet && options.loading && <p role="status">{t("Checking credit…", "جارٍ التحقق من الرصيد…", "Hämtar saldo…")}</p>}
        {allowWallet && options.error && <p role="alert">{t("Wallet unavailable.", "تعذّر تحميل المحفظة.", "Plånboken är inte tillgänglig.")}
          {" "}<button type="button" className="hs-text-button" onClick={() => void options.refetch().catch(() => undefined)}>{text("retry")}</button></p>}
        {allowWallet && !options.error && !options.loading && <div className={css.wallet}>
          <div><strong>{t("Wallet balance", "رصيد المحفظة", "Plånbokssaldo")}</strong>{usd(balance)}</div>
          {(balance > 0 || credit) && <>
            <label htmlFor="credit">{t("Use from wallet (USD)", "المبلغ من المحفظة بالدولار", "Använd saldo (USD)")}</label>
            <div>
              <input id="credit" inputMode="decimal" dir="ltr" placeholder="0.00" maxLength={11} value={credit}
                disabled={busy} onChange={event => setCredit(event.target.value)} aria-invalid={wallet === null} aria-describedby="credit-help" />
              <button type="button" disabled={busy || !limit} onClick={() => setCredit((limit / 100).toFixed(2))}>
                {t("Use max", "استخدم الحد الأقصى", "Använd max")}</button>
              {credit && <button type="button" disabled={busy} onClick={() => setCredit("")}>{text("remove")}</button>}
            </div>
            <p id="credit-help" role={wallet === null ? "alert" : undefined}>
              {wallet === null && t("Check the amount. ", "تحقق من المبلغ. ", "Kontrollera beloppet. ")}
              {t("Maximum", "الحد الأقصى", "Högst")} {usd(limit)} · {t("Card minimum", "الحد الأدنى للبطاقة", "Minst på kortet")} {usd(50)}
            </p>
          </>}
        </div>}
      </section>
    </div>
    <aside className={css.summary}>
      <div className={css.summaryTitle}><span>MAISON DAMAS</span><Icon name="bag" size={26} /></div>
      <h2>{text("summary")}</h2>
      <dl>
        <div><dt>{text("subtotal")} ({count})</dt><dd>{usd(totalMinor)}</dd></div>
        <div><dt>{t("Shipping", "الشحن", "Frakt")}</dt><dd>{usd(0)}</dd></div>
        <div><dt>{t("Additional tax", "الضريبة الإضافية", "Tillkommande skatt")}</dt><dd>{usd(0)}</dd></div>
        <div><dt>{t("Store fees", "رسوم المتجر", "Butiksavgifter")}</dt><dd>{usd(0)}</dd></div>
        <div className={css.total}><dt>{text("total")}</dt><dd>{usd(totalMinor)}</dd></div>
        {!!wallet && <div><dt>{t("From wallet", "من المحفظة", "Från plånbok")}</dt><dd>−{usd(wallet)}</dd></div>}
      </dl>
      <div className={css.amount} aria-live="polite" aria-atomic="true">
        <span>{sandbox ? t("Test card total", "المبلغ التجريبي", "Testbelopp") : t("Charged to card", "يُخصم من البطاقة", "Debiteras kortet")}</span>
        <strong>{wallet === null ? "—" : usd(card)}</strong>
        {rate && wallet !== null && <>
          <bdi>≈ {formatMoney(card / 100 * rate.perUsd, locale, currency)}</bdi>
          <small><bdi>1 USD = {rate.perUsd} {currency}</bdi> · {new Date(rate.asOf).toLocaleDateString(locale)}</small>
        </>}
      </div>
      {!sandbox && <p>{t("Charged in USD. Your bank may apply its own exchange rate and fees.",
        "الخصم بالدولار الأمريكي. قد يطبّق مصرفك سعر صرف ورسومًا خاصة به.", "Debiteras i USD. Din bank kan använda egen växelkurs och ta ut avgifter.")}</p>}
      {currency !== "USD" && !rate && !options.loading && <p>{t("Local estimate unavailable.", "التقدير بالعملة المحلية غير متاح.", "Lokal prisuppskattning saknas.")}</p>}
      <p>{text("latestPrice")}</p>
      {!enabled && <p className={css.notice} role="status">{text("checkoutUnavailable")}</p>}
      {process.env.NEXT_PUBLIC_PAYMENT_MODE === "test" && enabled && <p className={sandbox ? css.notice : undefined}>{text("testCheckout")}</p>}
      {error && <p className={css.notice} role="alert">{error}</p>}
      <button data-testid="checkout-submit" type="submit" className={css.pay} disabled={!enabled || disabled || wallet === null || card < 50}>
        <Icon name="lock" size={19} />{text(busy ? "checkoutBusy" : "checkout")}
      </button>
      <p className={css.secure}>{text("securePayment")}</p>
    </aside>
  </form>;
}
