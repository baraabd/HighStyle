import { orderMoney, orderDate } from "@/utils/orderMoney";
import CommonBreadcrumb from "@/CommonComponents/CommonBreadcrumb";
import CommonCardHeader from "@/CommonComponents/CommonCardHeader";
import { useQuery } from "@apollo/client/react";
import type { ReactNode } from "react";
import Spinner from "@/CommonComponents/Spinner";
import { GET_ORDER_LIST } from "@/GraphQL/Queries/transactionQueries";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";
import Pagination, { usePagination } from "@/CommonComponents/Pagination";
import type { OrderList, SalesOrder } from "../order";

type OrderTableProps = {
  title?: string;
  actions?: (order: SalesOrder) => ReactNode;
};

export default function SalesOrders({ title, actions }: OrderTableProps) {
  const pager = usePagination();
  const { data, loading, error } = useQuery<OrderList>(GET_ORDER_LIST, {
    variables: { page: pager.page, limit: pager.limit },
  });
  const { i18LangStatus } = useAppSelector(store => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);
  const arabic = i18LangStatus === "ar";
  const orders = data?.getAllOrders?.orders;
  return <>
    <CommonBreadcrumb title={title ?? t("sales.orders.title")} parent={t("sales.type")} />
    <div className="container-fluid">
      <div className="card">
        <CommonCardHeader title={title ?? t("sales.orders.manageOrder")} />
        <div className="card-body">
          {error ? <p role="alert">{arabic ? "تعذر تحميل الطلبات" : "Could not load orders"}</p>
            : loading ? <Spinner />
            : !orders?.length ? <p role="status">{t("sales.orders.noOrderFound")}</p>
            : <div className="table-responsive">
              <table className="table align-middle">
                <thead><tr>
                  {["customer", "price", "paymentStatus", "orderStatus", "deliveryCity", "totalProduct", "createdAt"].map(column =>
                    <th key={column} scope="col">{t(`sales.orders.columns.${column}`)}</th>)}
                  <th scope="col">{t("table.action")}</th>
                </tr></thead>
                <tbody>{orders.map(item => (
                  <tr key={item.id}>
                    <td>{item.user?.firstname || "—"}</td>
                    <td><bdi>{orderMoney(item, i18LangStatus)}</bdi></td>
                    <td>{item.paymentStatus || "—"}</td>
                    <td>{item.orderStatus || "—"}</td>
                    <td>{item.shippingAddress?.city || "—"}</td>
                    <td>{item.products.reduce((sum, product) => sum + product.quantity, 0)}</td>
                    <td><bdi>{orderDate(item.createdAt)}</bdi></td>
                    <td>{actions ? actions(item) : item.isGulf && process.env.NEXT_PUBLIC_GULF_ENABLED === "true"
                      ? <a href={`/${i18LangStatus}/sales/gulf`}>{t("Gulf operations")}</a>
                      : arabic ? "حجز الاستلام غير متاح" : "Pickup unavailable"}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>}
          <Pagination count={data?.getAllOrders?.totalCount} {...pager} />
        </div>
      </div>
    </div>
  </>;
}
