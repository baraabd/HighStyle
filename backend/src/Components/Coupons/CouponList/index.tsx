import { orderDate } from "@/utils/orderMoney";
import CommonBreadcrumb from "@/CommonComponents/CommonBreadcrumb";
import CommonCardHeader from "@/CommonComponents/CommonCardHeader";
import { COUPON_LIST } from "../../../GraphQL/Queries/couponQueries";
import { useMutation, useQuery } from "@apollo/client";
import Link from "next/link";
import { Fragment, useState } from "react";
import { toast } from "react-toastify";
import { Button, Card, CardBody, Col, Container, Modal, ModalBody, ModalFooter, ModalHeader, Row, Spinner } from "reactstrap";
import { DELETE_COUPON } from "@/GraphQL/Mutations/couponMutations";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";
import Pagination, { usePagination } from "@/CommonComponents/Pagination";

type Coupon = { id: string; name: string; code: string; statusActive: boolean; discountType: string; discountValue: number; startDate: string; endDate: string };

const ListCoupons = () => {
  const [isDeleteId, setIsDeleteId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const pager = usePagination();

  const { data: allCouponData, refetch, loading } = useQuery<{ getAllCoupons: { coupons: Coupon[]; total: number } }>(COUPON_LIST, { variables: { pagination: { page: pager.page, limit: pager.limit } } });
  const [deleteCoupon] = useMutation<{ deleteCoupons: boolean }>(DELETE_COUPON);

  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);

  const handleDeleteCoupon = async () => {
    try {
      setIsDeleting(true);
      const { data } = await deleteCoupon({
        variables: { ids: [isDeleteId] },
      });
      if (!data?.deleteCoupons) throw new Error("Deletion failed");
      toast.success("Deleted Coupon successfully");
      setModalOpen(false);
      await refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Request failed");
    } finally {
      setIsDeleting(false);
    }
  };

  const toggleModal = () => setModalOpen(!modalOpen);
  const lang = i18LangStatus;

  return (
    <Fragment>
      <CommonBreadcrumb title={t("coupon.couponlist.breadcrumb_list_coupons")} parent={t("coupon.couponlist.coupons")} />
      <Container fluid>
        <Row>
          <Col sm="12">
            <Card>
              <CommonCardHeader title={t("coupon.couponlist.title")} />
              <CardBody>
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
                                  <span style={{ cursor: "pointer" }} onClick={() => {
                                    setIsDeleteId(item.id);
                                    toggleModal();
                                  }}>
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
              </CardBody>
            </Card>
          </Col>
        </Row>
      </Container>
      <Modal isOpen={modalOpen} toggle={toggleModal} className="modal-dialog-centered">
        <ModalHeader toggle={toggleModal}>{t("coupon.couponlist.confirmDeletionTitle")}</ModalHeader>
        <ModalBody>
          {t("coupon.couponlist.confirmDeletionMessage")}
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" onClick={toggleModal}>{t("coupon.couponlist.cancel")}</Button>
          <Button color="primary" onClick={handleDeleteCoupon} disabled={isDeleting}>
            {isDeleting ? <Spinner size="sm" /> : t("coupon.couponlist.delete")}
          </Button>
        </ModalFooter>
      </Modal>
    </Fragment>
  );
};

export default ListCoupons;
