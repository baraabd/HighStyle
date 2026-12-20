import { useQuery } from "@apollo/client/react";
import { useAppSelector } from "@/Redux/Hooks";
import { GET_ORDER_SUMMARY, type OrderSummary } from "@/GraphQL/Queries/transactionQueries";
import CommonBreadcrumb from "@/CommonComponents/CommonBreadcrumb";
import Pagination, { usePagination } from "@/CommonComponents/Pagination";
import { orderMoney } from "@/utils/orderMoney";
import { label } from "@/Components/Sales/Gulf/format";

export default function Reports() {
  const language = useAppSelector(store => store.LangReducer.i18LangStatus);
  const tr = (ar: string, en: string) => language === "ar" ? ar : en;
  const pager = usePagination();
  const { data, error, loading } = useQuery<OrderSummary>(GET_ORDER_SUMMARY, {
    variables: { page: pager.page, limit: pager.limit }, fetchPolicy: "network-only",
  });
  const result = data?.getAllOrders;
  const counts = new Map<string, number>();
  for (const order of result?.orders ?? []) {
    const key = order.paymentStatus;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return <section>
    <CommonBreadcrumb title={tr("تقارير الطلبات", "Order reports")} parent={tr("المبيعات", "Sales")} />
    <div className="md-admin-intro">
      <h2>{tr("حالات الدفع في هذه الصفحة", "Payment status on this page")}</h2>
      <p>{tr("تعرض القائمة قيمة كل طلب بعملته الأصلية ولا تمثّل صافي التسوية.",
        "Order values are shown in their original currency. Settlement amounts may differ.")}</p>
      <div className="d-flex flex-wrap gap-3">
        {[...counts].map(([key, count]) => <strong key={key}>{label(key, tr)} · {count}</strong>)}
      </div>
    </div>
    {error ? <p role="alert">{tr("تعذّر تحميل الطلبات.", "Unable to load orders.")}</p> :
      loading ? <p role="status">{tr("جارٍ تحميل الطلبات…", "Loading orders…")}</p> :
      <div className="table-responsive">
        <table className="table">
          <thead><tr>
            <th>{tr("رقم الطلب", "Order")}</th>
            <th>{tr("الدفع", "Payment")}</th>
            <th>{tr("حالة الطلب", "Order status")}</th>
            <th>{tr("القيمة", "Amount")}</th>
          </tr></thead>
          <tbody>{result?.orders.map(order => <tr key={order.id}>
            <td><bdi>{order.id}</bdi></td><td>{label(order.paymentStatus, tr)}</td>
            <td>{label(order.orderStatus, tr)}</td><td><bdi>{orderMoney(order, language)}</bdi></td>
          </tr>)}</tbody>
        </table>
      </div>}
    <Pagination {...pager} count={result?.totalCount} />
  </section>;
}
