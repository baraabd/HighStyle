import SalesOrders from "@/Components/Sales/SaleOrders";
import { INVOICE_SEND_EMAIL } from "@/GraphQL/Mutations/invoiceMutations";
import type { SalesOrder } from "@/Components/Sales/order";
import { useMutation } from "@apollo/client/react";
import { useAppSelector } from "@/Redux/Hooks";
import { toast } from "react-toastify";

export default function Invoice() {
  const { i18LangStatus } = useAppSelector(store => store.LangReducer);
  const arabic = i18LangStatus === "ar";
  async function download(invoice: SalesOrder) {
    try {
      const { invoiceDocument } = await import("./document");
      invoiceDocument(invoice).save("Invoice_" + invoice.id + ".pdf");
    } catch { toast.error(i18LangStatus === "ar" ? "تعذّر إنشاء الفاتورة" : "Invoice unavailable"); }
  }
  const [sendInvoice, { loading }] = useMutation<{ sendInvoiceEmail: boolean }>(INVOICE_SEND_EMAIL);

  const sendEmail = async (invoice: SalesOrder) => {
    const { user, shippingAddress: address, products, createdAt, finalTotal, id, orderStatus, paymentStatus, updatedAt } = invoice;
    if (invoice.isCjSandbox || invoice.isGulf !== false || !address || loading) return;
    const { city, country, postalCode, state, street } = address;
    try {
      const { invoiceDocument } = await import("./document");
      const result = await sendInvoice({ variables: {
        invoice: {
          createdAt, finalTotal, id, orderStatus, paymentStatus, updatedAt,
          products: products.map(({ productId, productType, quantity }) => ({ productId, productType, quantity })),
          shippingAddress: { city, country, postalCode, state, street },
          user: { email: user.email, firstname: user.firstname, lastname: user.lastname },
        },
        pdfBase64: invoiceDocument(invoice).output("datauristring").split(",")[1],
      } });
      if (!result.data?.sendInvoiceEmail) throw new Error("Invoice unavailable");
      toast.success(i18LangStatus === "ar" ? "تم تقديم طلب الإرسال" : "Invoice submitted for delivery");
    } catch {
      toast.error(i18LangStatus === "ar" ? "تعذر إرسال الفاتورة" : "Could not send invoice");
    }
  };

  return <SalesOrders title={arabic ? "الفواتير" : "Invoices"} actions={item => <>
    <button className="btn btn-primary btn-sm" type="button" onClick={() => download(item)} disabled={item.paymentStatus === "PENDING" || !item.user}>
      {arabic ? "تنزيل" : "Download"}
    </button>{" "}
    {!item.isCjSandbox && item.isGulf === false && <button
                                className="btn btn-success btn-sm"
                                type="button"
                                onClick={() => sendEmail(item)}
                                disabled={loading || !item.user || !item.shippingAddress || item.paymentStatus === "PENDING"}
                              >
      {arabic ? "إرسال بالبريد" : "Send email"}
    </button>}
  </>} />;
}
