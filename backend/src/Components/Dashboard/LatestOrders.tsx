import { useTranslation } from "@/app/i18n/client";
import { orderMoney } from "@/utils/orderMoney";
import CommonCardHeader from "@/CommonComponents/CommonCardHeader";
import { GET_ORDER_SUMMARY, type OrderSummary } from "@/GraphQL/Queries/transactionQueries";
import { useAppSelector } from "@/Redux/Hooks";
import { useQuery } from "@apollo/client";
import Link from "next/link";
import { Card, CardBody, Col, Table } from "reactstrap";

const LatestOrders = () => {
  const { data, error, loading } = useQuery<OrderSummary>(GET_ORDER_SUMMARY, { variables: { page: 1, limit: 4 } });
  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);

  return (
    <Col xl="12">
      <Card>
        <CommonCardHeader title={t("latestOrders")} />
        <CardBody>
          <div className="user-status table-responsive latest-order-table">
            {(error || loading) && <p role="status">{loading ? "…" : t("sales.orders.noOrderFound")}</p>}
            <Table borderless>
              <thead>
                <tr>
                  <th scope="col">{t("orderId")}</th>
                  <th scope="col">{t("sales.orders.columns.price")}</th>
                  <th scope="col">{t("sales.orders.columns.paymentStatus")}</th>
                  <th scope="col">{t("sales.orders.columns.orderStatus")}</th>
                </tr>
              </thead>
              <tbody>
                {data?.getAllOrders?.orders.map(order => (
                  <tr key={order.id}>
                    <td><bdi>{order.id}</bdi></td>
                    <td className="digits"><bdi>{orderMoney(order, i18LangStatus)}</bdi></td>
                    <td className="font-primary">{order.paymentStatus}</td>
                    <td className="digits">{order.orderStatus}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Link className="btn btn-primary" href={`/${i18LangStatus}/sales/orders`}>
              {t("viewAllOrders")}
            </Link>
          </div>
        </CardBody>
      </Card>
    </Col>
  );
};

export default LatestOrders;
