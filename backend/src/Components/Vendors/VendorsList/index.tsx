import Pagination, { usePagination } from "@/CommonComponents/Pagination";
import CommonBreadcrumb from "@/CommonComponents/CommonBreadcrumb";
import { useMutation, useQuery } from "@apollo/client/react";
import Link from "next/link";
import { Fragment, useState } from "react";
import { Edit, Trash2 } from "react-feather";
import { toast } from "react-toastify";
import ActionDialog from "@/CommonComponents/ActionDialog";
import Spinner from "@/CommonComponents/Spinner";
import { DELETE_VENDOR } from '../../../GraphQL/Mutations/vendorMutations'
import { VENDOR_LIST } from '../../../GraphQL/Queries/vendorQueries'
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";

type Vendor = { id: string; name: string; businessType: string; contactNumber: string; email: string; address: string; status: string };
const VendorsList = () => {
  const pager = usePagination();
    const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
    const { t } = useTranslation(i18LangStatus);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const { data, loading, error, refetch } = useQuery<{ vendors: { vendors: Vendor[]; totalCount: number } }>(VENDOR_LIST, { variables: { page: pager.page, limit: pager.limit } });
  const [deleteVendor] = useMutation<{ deleteVendor: { success: boolean } }>(DELETE_VENDOR)

  if (loading) return <div className="d-flex justify-content-center py-5">
    <Spinner style={{ color: '#ff8084' }} />
  </div>;
  if (error) return <p>Error fetching user list</p>;

  const handleDeleteVendor = async () => {
    if (!deleteId) return;
    try {
      const { data } = await deleteVendor({
        variables: { deleteVendorId: deleteId },
      });
      if (!data?.deleteVendor.success) throw new Error("Deletion failed");
      toast.success(t("vendors.vendorList.deletedVendorSuccessfully"));
      setDeleteId(null);
      await refetch();
    } catch (error) {
      console.error("Error deleting User:", error);
      toast.error(t("vendors.vendorList.failedToDeleteVendor"));
    }
  }

  const lang = i18LangStatus;

  return (
    <Fragment>
      <CommonBreadcrumb title={t("vendors.vendorList.title")} parent={t("vendors.vendorList.vendors")} />
      <div className="container-fluid">
        <div className="card">
          <div className="card-header">
            <h5>{t("vendors.vendorList.vendorDetails")}</h5>
          </div>
          <div className="card-body">
            <div className="btn-popup pull-right">
              <Link href={`/${lang}/vendors/create-vendors`}>
                <button className="btn btn-secondary" type="submit">
                  {t("vendors.vendorList.createVendor")}
                </button>
              </Link>
            </div>
            <div className="clearfix"></div>
            <div id="batchDelete" className="category-table user-list order-table coupon-list-delete">
              <table className="table mt-5 w-full" style={{ minWidth: '1200px' }}>
                <thead>
                  <tr>
                    <th className="text-uppercase">{t("vendors.vendorList.name")}</th>
                    <th className="text-uppercase">{t("vendors.vendorList.businessType")}</th>
                    <th className="text-uppercase">{t("vendors.vendorList.contactNumber")}</th>
                    <th className="text-uppercase">{t("vendors.vendorList.email")}</th>
                    <th className="text-uppercase">{t("vendors.vendorList.address")}</th>
                    <th className="text-uppercase">{t("vendors.vendorList.status")}</th>
                    <th className="text-uppercase">{t("vendors.vendorList.action")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.vendors?.vendors?.length ? (
                    data.vendors.vendors.map((vendor) => (
                      <tr key={vendor.id}>
                        <td className="align-middle">{vendor.name}</td>
                        <td className="align-middle">{vendor.businessType}</td>
                        <td className="align-middle">{vendor.contactNumber}</td>
                        <td className="align-middle">{vendor.email}</td>
                        <td className="align-middle">{vendor.address}</td>
                        <td className="align-middle">{vendor.status}</td>
                        <td className="align-middle">
                          <Link href={`/${lang}/vendors/create-vendors?id=${vendor.id}`}>
                            <button className="btn btn-transparent p-1" type="submit">
                              <Edit />
                            </button>
                          </Link>
                          <button className="btn btn-transparent p-1" type="submit">
                            <Trash2
                              onClick={() => setDeleteId(vendor.id)}
                            />
                          </button>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} className="text-center">
                          {t("vendors.vendorList.noVendorsFound")}
                      </td>
                    </tr>
                  )}
                </tbody>

              </table>
            </div>
            <Pagination {...pager} count={data?.vendors?.totalCount} />
          </div>
        </div>
      </div>
      {deleteId && <ActionDialog
        title={t("vendors.vendorList.confirmDeletion")}
        confirm={t("vendors.vendorList.delete")}
        cancel={t("vendors.vendorList.cancel")}
        onDismiss={() => setDeleteId(null)}
        onConfirm={handleDeleteVendor}
        destructive
      >
        {t("vendors.vendorList.deleteConfirmationMessage")}
      </ActionDialog>}
    </Fragment>
  );
};

export default VendorsList;
