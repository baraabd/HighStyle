import { orderDate } from "@/utils/orderMoney";
import CommonBreadcrumb from "@/CommonComponents/CommonBreadcrumb";
import CommonCardHeader from "@/CommonComponents/CommonCardHeader";
import { COUPON_LIST } from "../../../GraphQL/Queries/couponQueries";
import { useMutation, useQuery } from "@apollo/client/react";
import Link from "next/link";
import { Fragment, useState } from "react";
import { toast } from "react-toastify";
import ActionDialog from "@/CommonComponents/ActionDialog";
import Spinner from "@/CommonComponents/Spinner";
import { DELETE_COUPON } from "@/GraphQL/Mutations/couponMutations";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";
import Pagination, { usePagination } from "@/CommonComponents/Pagination";

type Coupon = { id: string; name: string; code: string; statusActive: boolean; discountType: string; discountValue: number; startDate: string; endDate: string };

const ListCoupons = () => {
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const pager = usePagination();

  const { data: allCouponData, refetch, loading } = useQuery<{ getAllCoupons: { coupons: Coupon[]; total: number } }>(COUPON_LIST, { variables: { pagination: { page: pager.page, limit: pager.limit } } });
  const [deleteCoupon] = useMutation<{ deleteCoupons: boolean }>(DELETE_COUPON);

  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);

  const handleDeleteCoupon = async () => {
    if (!deleteId) return;
    try {
      const { data } = await deleteCoupon({
        variables: { ids: [deleteId] },
      });
      if (!data?.deleteCoupons) throw new Error("Deletion failed");
      toast.success("Deleted Coupon successfully");
      setDeleteId(null);
      await refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Request failed");
    }
  };

  const lang = i18LangStatus;

  return (
    <Fragment>
      <CommonBreadcrumb title={t("coupon.couponlist.breadcrumb_list_coupons")} parent={t("coupon.couponlist.coupons")} />
      <div className="container-fluid">
        <div className="row">
          <div className="col-sm-12">
            <div className="card">
              <CommonCardHeader title={t("coupon.couponlist.title")} />
              <div className="card-body">
                <div id="batchDelete" className="category-table order-table coupon-list-delete">
                  {loading ? (
                    <div className="text-center">
                      <Spinner style={{ color: '#ff8084' }} />
                    </div>
                  ) : (
                    <table className="table mt-3 w-full" style={{ minWidth: '1200px' }}>
                      <thead>
                        <tr>
                          <th className="text-uppercase">{t("coupon.couponlist.name")}</th>
                          <th className="text-uppercase">{t("coupon.couponlist.code")}</th>
                          <th className="text-uppercase">{t("coupon.couponlist.status")}</th>
                          <th className="text-uppercase">{t("coupon.couponlist.discount_type")}</th>
                          <th className="text-uppercase">{t("coupon.couponlist.discount_value")}</th>
                          <th className="text-uppercase">{t("coupon.couponlist.start_date")}</th>
                          <th className="text-uppercase">{t("coupon.couponlist.end_date")}</th>
                          <th className="text-uppercase">{t("coupon.couponlist.action")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {allCouponData?.getAllCoupons?.coupons?.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="text-center">{t("coupon.couponlist.no_coupon_found")}</td>
                          </tr>
                        ) : (
                          allCouponData?.getAllCoupons?.coupons?.map(item => (
                            <tr key={item.id}>
                              <td className="align-middle">{item.name}</td>
                              <td className="align-middle">{item.code}</td>
                              <td className="align-middle">
                                {item.statusActive ? "Active" : "Expired"}
                              </td>
                              <td className="align-middle">{item.discountType}</td>
                              <td className="align-middle">{item.discountValue}</td>
                              <td className="align-middle">{orderDate(item.startDate)}</td>
                              <td className="align-middle">{orderDate(item.endDate)}</td>
                              <td className="align-middle">
                                <div style={{ display: "flex", justifyContent: "start", gap: "10px" }}>
                                  <Link href={`/${lang}/coupons/create-coupons?id=${item.id}`}>
                                    <span style={{ cursor: "pointer" }}>
                                      <i className="fa fa-pencil" style={{ color: "rgb(40, 167, 69)", fontSize: "18px" }} />
                                    </span>
                                  </Link>
                                  <span style={{ cursor: "pointer" }} onClick={() => setDeleteId(item.id)}>
                                    <i className="fa fa-trash" style={{ color: "#e4566e", fontSize: "18px" }} />
                                  </span>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  )}
                  <Pagination
                    count={allCouponData?.getAllCoupons?.total}
                    {...pager}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      {deleteId && <ActionDialog
        title={t("coupon.couponlist.confirmDeletionTitle")}
        confirm={t("coupon.couponlist.delete")}
        cancel={t("coupon.couponlist.cancel")}
        onDismiss={() => setDeleteId(null)}
        onConfirm={handleDeleteCoupon}
        destructive
      >
        {t("coupon.couponlist.confirmDeletionMessage")}
      </ActionDialog>}
    </Fragment>
  );
};

export default ListCoupons;
