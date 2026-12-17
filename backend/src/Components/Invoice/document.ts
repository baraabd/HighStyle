import jsPDF from "jspdf";
import { autoTable } from "jspdf-autotable";
import type { SalesOrder } from "@/Components/Sales/order";
import { orderMoney } from "@/utils/orderMoney";

export function invoiceDate(value: string) {
  const date = new Date(/^\d+$/.test(value) ? Number(value) : value);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString("en-GB") : "—";
}

export function invoiceDocument(invoice: SalesOrder) {
  const doc = new jsPDF();
  const { user, shippingAddress: address } = invoice;
  const city = address ? [address.street, address.city, address.state, address.country, address.postalCode].join(", ") : "-";
  doc.setFontSize(20).text("HIGHSTYLE", 14, 22);
  doc.setFontSize(11).text(`Invoice #${invoice.id}`, 14, 31);
  doc.text(invoiceDate(invoice.createdAt), 196, 31, { align: "right" });
  autoTable(doc, {
    startY: 40,
    theme: "grid",
    headStyles: { fillColor: [39, 33, 25] },
    head: [["Customer", "Details"]],
    body: [
      ["Name", [user.firstname, user.lastname].filter(Boolean).join(" ")],
      ["Email", user.email],
      ["Payment", invoice.paymentStatus],
      ["Order status", invoice.orderStatus],
      ["Shipping address", city],
    ],
  });
  autoTable(doc, {
    headStyles: { fillColor: [39, 33, 25] },
    head: [["Product ID", "Type", "Quantity"]],
    body: invoice.products.map(item => [item.productId, item.productType, item.quantity]),
    foot: [["Total", "", orderMoney(invoice).replace(/\u00a0/g, " ")]],
    footStyles: { fillColor: [92, 68, 36] },
    showFoot: "lastPage",
  });
  return doc;
}
