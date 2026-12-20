import { useApolloClient, useQuery } from "@apollo/client/react";
import { formatMoney } from "../storefront/commerce";
import { orderDate } from "../storefront/OrderSummary";
import { MANUAL, WALLET, type Invoice, type WalletItem } from "./documents";
import { localTime, variant, warrantyState } from "./presentation";
import { Empty, ItemTitle, Loading, Retry, useAccountText, useAction } from "./shared";

function Manual({ orderId, lineId }: { orderId: string; lineId: string }) {
  const { t } = useAccountText();
  const client = useApolloClient();
  const { run, pending, feedback } = useAction();
  async function download() {
    const { data } = await client.query({ query: MANUAL, variables: { orderId, lineId }, fetchPolicy: "no-cache" });
    if (!data?.purchaseManual) throw Error("Manual unavailable");
    const file = new Blob(["\uFEFF", data.purchaseManual], { type: "text/plain;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = "HighStyle-" + lineId + ".txt";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 15000);
  }
  return <div>
    <button className="ac-secondary" disabled={pending} onClick={() => void run(download, t("بدأ التنزيل.", "Download started."))}>
      {t("تنزيل كتيّب الاستخدام", "Download manual")} ↓
    </button>
    {feedback}
  </div>;
}

function Proof({ invoice, items, orderId, walletMinor }: {
  invoice: Invoice; items: WalletItem[]; orderId: string; walletMinor: number;
}) {
  const { text, locale, t } = useAccountText();
  const amount = (minor: number | null) => minor == null ? "—" : formatMoney(minor / invoice.scale, locale, invoice.currency.toUpperCase());
  return <section className="ac-proof">
    <div className="ac-row">
      <div>
        <span className="ac-kicker" dir="ltr">HIGHSTYLE</span>
        <h3>{invoice.kind === "TAX_INVOICE" ? t("فاتورة ضريبية", "Tax invoice") : t("إيصال شراء", "Purchase receipt")}</h3>
      </div>
      <button className="ac-secondary" onClick={() => window.print()}>{t("طباعة أو حفظ PDF", "Print or save PDF")}</button>
    </div>
    <div className="ac-row"><bdi>{invoice.number}</bdi><time dateTime={invoice.issuedAt}>{orderDate(invoice.issuedAt, locale)}</time></div>
    <p>{text("orderReference")} · <bdi>{orderId}</bdi></p>
    <div className="ac-parties">
      {invoice.issuerName && <div>
        <strong>{invoice.issuerName}</strong>
        <span dir="auto">{invoice.issuerAddress}</span>
        {invoice.issuerTaxId && <span>{t("الرقم الضريبي", "Tax ID")} · <bdi>{invoice.issuerTaxId}</bdi></span>}
      </div>}
      {(invoice.buyerName || invoice.buyerAddress || invoice.buyerEmail) && <div>
        <strong>{invoice.buyerName}</strong><span dir="auto">{invoice.buyerAddress}</span><bdi>{invoice.buyerEmail}</bdi>
      </div>}
    </div>
    <table>
      <thead><tr><th>{text("items")}</th><th>{text("quantity")}</th><th>{t("سعر الوحدة", "Unit price")}</th><th>{text("total")}</th></tr></thead>
      <tbody>{items.map(item => <tr key={item.lineId}>
        <th scope="row"><bdi>{item.title}</bdi> <small><bdi>{variant(item)}</bdi></small></th>
        <td>{item.quantity}</td><td><bdi>{amount(item.unitAmountMinor)}</bdi></td><td><bdi>{amount(item.totalAmountMinor)}</bdi></td>
      </tr>)}</tbody>
    </table>
    <dl>
      {invoice.shippingMinor > 0 && <div><dt>{text("delivery")}</dt><dd>{amount(invoice.shippingMinor)}</dd></div>}
      {invoice.dutyMinor > 0 && <div><dt>{t("الجمارك", "Duty")}</dt><dd>{amount(invoice.dutyMinor)}</dd></div>}
      {invoice.taxMinor != null && <div><dt>{t("الضريبة", "Tax")}</dt><dd>{amount(invoice.taxMinor)}</dd></div>}
      {walletMinor > 0 && walletMinor < invoice.amountMinor && <>
        <div><dt>{t("المدفوع من المحفظة", "Paid from wallet")}</dt><dd>{amount(walletMinor)}</dd></div>
        <div><dt>{t("المدفوع بالبطاقة", "Paid by card")}</dt><dd>{amount(invoice.amountMinor - walletMinor)}</dd></div>
      </>}
      <div><dt>{text("total")}</dt><dd>{amount(invoice.amountMinor)}</dd></div>
    </dl>
  </section>;
}

export default function WalletPanel({ orderId, walletMinor }: { orderId: string; walletMinor: number }) {
  const { t, locale } = useAccountText();
  const { data, error, refetch } = useQuery(WALLET, { variables: { orderId }, fetchPolicy: "no-cache" });
  if (error) return <Retry retry={refetch} />;
  if (!data) return <Loading />;
  const wallet = data.purchaseWallet;
  if (!wallet) return <Empty>{t("لا توجد وثائق شراء متاحة لهذا الطلب.", "No purchase documents are available for this order.")}</Empty>;
  const labels = {
    noWarranty: t("لم يُسجَّل ضمان لهذا المنتج.", "No warranty on file."),
    pendingWarranty: t("يبدأ الضمان عند تأكيد التسليم.", "Coverage starts on confirmed delivery."),
    coveredUntil: t("الضمان سارٍ حتى", "Covered until"),
    expiredOn: t("انتهى الضمان في", "Warranty expired on"),
  };
  return <>
    {wallet.invoice ? <Proof invoice={wallet.invoice} items={wallet.items} orderId={orderId} walletMinor={walletMinor} /> :
      <Empty>{t("المستند المالي غير متاح لهذا الطلب.", "Billing document unavailable for this order.")}</Empty>}
    <h2 className="ac-subheading">{t("الضمانات والكتيّبات", "Warranties & manuals")}</h2>
    {wallet.items.map(item => {
      const state = warrantyState(item.warrantyExpiresAt, item.warrantyMonths, Date.now());
      return <section className="ac-item" key={item.lineId}>
        <ItemTitle item={item} />
        <p>{item.warrantyMonths && <>{item.warrantyMonths} {t("شهرًا", "months")} · </>}{labels[state]}{" "}
          {item.warrantyExpiresAt && <time dateTime={item.warrantyExpiresAt}>{localTime(item.warrantyExpiresAt, locale)}</time>}
        </p>
        {item.hasManual && <Manual orderId={orderId} lineId={item.lineId} />}
      </section>;
    })}
  </>;
}
