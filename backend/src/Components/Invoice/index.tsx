import { orderMoney } from "@/utils/orderMoney";
import CommonBreadcrumb from "@/CommonComponents/CommonBreadcrumb";
import CommonCardHeader from "@/CommonComponents/CommonCardHeader";
import { Fragment } from "react";
import { Card, CardBody, Col, Container, Row, Button } from "reactstrap";
import { INVOICE_SEND_EMAIL } from "@/GraphQL/Mutations/invoiceMutations";
import type { OrderList, SalesOrder } from "@/Components/Sales/order";
import { invoiceDate, invoiceDocument } from "./document";
import { useMutation, useQuery } from "@apollo/client";
import { GET_ORDER_LIST } from "@/GraphQL/Queries/transactionQueries";
import { useTranslation } from "@/app/i18n/client";
import { useAppSelector } from "@/Redux/Hooks";
import { toast } from "react-toastify";


const Invoice = () => {
  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);
  const { data } = useQuery<OrderList>(GET_ORDER_LIST);
  const [sendInvoice, { loading }] = useMutation<{ sendInvoiceEmail: boolean }>(INVOICE_SEND_EMAIL);

  const sendEmail = async (invoice: SalesOrder) => {
    const { user, shippingAddress: address, products, createdAt, finalTotal, id, orderStatus, paymentStatus, updatedAt } = invoice;
    if (invoice.isGulf !== false || !address || loading) return;
    const { city, country, postalCode, state, street } = address;
    try {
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

  return (
    <Fragment>
      <CommonBreadcrumb title="Invoice" parent="Invoice" />
      <Container fluid>
        <Row>
          <Col sm="12">
            <Card>
              <CommonCardHeader title="Invoice List" />
              <CardBody>
                <table className="table mt-5 w-full " style={{ minWidth: '1200px' }}>
                  <thead>
                    <tr>
                      <th className="text-uppercase">{t("sales.orders.columns.customer")}</th>
                      <th className="text-uppercase">{t("sales.orders.columns.price")}</th>
                      <th className="text-uppercase">{t("sales.orders.columns.paymentStatus")}</th>
                      <th className="text-uppercase">{t("sales.orders.columns.orderStatus")}</th>
                      <th className="text-uppercase">{t("sales.orders.columns.deliveryCity")}</th>
                      <th className="text-uppercase">{t("sales.orders.columns.totalProduct")}</th>
                      <th className="text-uppercase">{t("sales.orders.columns.createdAt")}</th>
                      <th className="text-uppercase">{t("table.action")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data?.getAllOrders.orders?.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="text-center">{t("sales.orders.noOrderFound")}</td>
                      </tr>
                    ) : (
                      data?.getAllOrders.orders?.map(item => (
                        <tr key={item.id}>
                          <td className="align-middle">
                            {item?.user?.firstname || "N/A"}
                          </td>
                          <td className="align-middle"><bdi>{orderMoney(item, i18LangStatus)}</bdi></td>
                          <td className="align-middle">
                            {item?.paymentStatus || "N/A"}
                          </td>
                          <td className="align-middle">{item.orderStatus || "N/A"}</td>
                          <td className="align-middle">{item?.shippingAddress?.city || "N/A"}</td>
                          <td className="align-middle">
                            {item?.products.reduce((sum, item) => sum + item.quantity, 0)}
                          </td>
                          <td className="align-middle">{invoiceDate(item.createdAt)}</td>
                          <td>
                            <Button color="primary" size="sm" onClick={() => invoiceDocument(item).save(`Invoice_${item.id}.pdf`)} disabled={item?.paymentStatus === 'PENDING'}>{i18LangStatus === "ar" ? "تنزيل" : "Download"}</Button>{" "}
                            {item.isGulf === false && <Button color="success" size="sm" onClick={() => sendEmail(item)} disabled={loading || !item.shippingAddress || item.paymentStatus === "PENDING"}>{i18LangStatus === "ar" ? "إرسال بالبريد" : "Send email"}</Button>}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </CardBody>
            </Card>
          </Col>
        </Row>
      </Container>
    </Fragment>
  );
};

export default Invoice;