import { orderMoney, orderDate } from "@/utils/orderMoney";
import CommonBreadcrumb from "@/CommonComponents/CommonBreadcrumb";
import CommonCardHeader from "@/CommonComponents/CommonCardHeader";
import { useQuery } from "@apollo/client/react";
import { Fragment } from "react";
import Spinner from "@/CommonComponents/Spinner";
import { GET_TRANSACTION } from "../../../GraphQL/Queries/transactionQueries";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";
import Pagination, { usePagination } from "@/CommonComponents/Pagination";

type Transaction = {
  id: string;
  transactionId: string;
  createdAt: string;
  order: { user: { firstname: string | null }; finalTotal: number; currency: string | null; paymentStatus: string; orderStatus: string; shippingAddress: { city: string } | null } | null;
};

const SalesTransaction = () => {

  const pager = usePagination();

  const { data, loading } = useQuery<{ getAllTransactions: { transactions: Transaction[]; totalCount: number } }>(GET_TRANSACTION, { variables: { page: pager.page, limit: pager.limit } });
  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);

  return (
    <Fragment>
      <CommonBreadcrumb title={t("sales.transactions.title")} parent={t("sales.type")} />
      <div className="container-fluid">
        <div className="row">
          <div className="col-sm-12">
            <div className="card">
              <CommonCardHeader title={t("sales.transactions.details")} />
              <div className="card-body">
                <div id="batchDelete" className="transactions">
                  {/* Loader */}
                  {loading ? (
                    <div className="text-center my-5">
                      <Spinner style={{ color: '#ff8084' }} />
                    </div>
                  ) : (
                    <table className="table mt-5 w-full" style={{ minWidth: '1200px' }}>
                      <thead>
                        <tr>
                          <th className="text-uppercase">{t("sales.transactions.columns.customer")}</th>
                          <th className="text-uppercase">{t("sales.transactions.columns.price")}</th>
                          <th className="text-uppercase">{t("sales.transactions.columns.paymentStatus")}</th>
                          <th className="text-uppercase">{t("sales.transactions.columns.orderStatus")}</th>
                          <th className="text-uppercase">{t("sales.transactions.columns.deliveryCity")}</th>
                          <th className="text-uppercase">{t("sales.transactions.columns.transactionId")}</th>
                          <th className="text-uppercase">{t("sales.transactions.columns.createdAt")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data?.getAllTransactions?.transactions?.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="text-center">{t("sales.transactions.noTransactionFound")}</td>
                          </tr>
                        ) : (
                          data?.getAllTransactions?.transactions.map(item => (
                            <tr key={item.id}>
                              <td className="align-middle">
                                {item?.order?.user?.firstname || "N/A"}
                              </td>
                              <td className="align-middle"><bdi>{orderMoney(item?.order, i18LangStatus)}</bdi></td>
                              <td className="align-middle">
                                {item?.order?.paymentStatus || "N/A"}
                              </td>
                              <td className="align-middle">{item.order?.orderStatus || "N/A"}</td>
                              <td className="align-middle">{item?.order?.shippingAddress?.city || "N/A"}</td>
                              <td className="align-middle">{item.transactionId}</td>
                              <td className="align-middle">{orderDate(item.createdAt)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  )}
                  <Pagination
                    count={data?.getAllTransactions?.totalCount}
                    {...pager}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Fragment>
  );
};

export default SalesTransaction;
