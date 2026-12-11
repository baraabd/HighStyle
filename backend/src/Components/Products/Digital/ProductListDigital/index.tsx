import CommonBreadcrumb from "@/CommonComponents/CommonBreadcrumb";
import { useMutation, useQuery } from "@apollo/client";
import { Button, FormGroup, Modal, ModalHeader, ModalBody, ModalFooter, Spinner } from "reactstrap";
import { GET_DIGITAL_PRODUCT } from '../../../../GraphQL/Queries/productQueries';
import { useState } from "react";
import { DELETE_DIGITAL_PRODUCT } from "@/GraphQL/Mutations/productMutation";
import { toast } from "react-toastify";
import Link from "next/link";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";
import Pagination from "@/CommonComponents/Pagination";

const ProductListDigital = () => {
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [isDeleteId, setIsDeleteId] = useState<string | undefined>(undefined);
  const [modalOpen, setModalOpen] = useState(false);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [page, setPage] = useState(0);

  const { data: allProductData, refetch, loading } = useQuery(GET_DIGITAL_PRODUCT, { variables: { pagination: { page: page + 1, limit: rowsPerPage }, status: statusFilter || null }, fetchPolicy: "network-only" });
  const [deleteDigitalProduct] = useMutation(DELETE_DIGITAL_PRODUCT);

  const formatedDate = (timestamp: number): string => {
    const date = new Date(timestamp);
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}-${month}-${year}`;
  };

  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);

  const handleStatusChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setPage(0);
    setStatusFilter(e.target.value);
  };

  const filteredProducts = allProductData?.digitalProducts?.products?.filter((item: any) => {
    return statusFilter ? item.status === statusFilter : true;
  });

  const handleDeleteDigitalProduct = async () => {
    if (isDeleteId) {
      try {
        const { data } = await deleteDigitalProduct({
          variables: { deleteDigitalProductId: isDeleteId },
        });

        if (data) {
          toast.success("Deleted Digital Product successfully");
          setModalOpen(false);
          refetch()
        }
      } catch (error) {
        toast.error(`Error deleting digital product: ${error.message || "Unknown error"}`);
        console.error("Error deleting digital product:", error);
      }
    }
  };

  const toggleModal = () => setModalOpen(!modalOpen);
  const lang = i18LangStatus;

  const handlePageChange = (page: any) => {
    setPage(page)

  };

  const handleRowsPerPageChange = ((event: any) => {
    setRowsPerPage(parseInt(event.target.value, 10));
    setPage(0);
  });

  return (
    <div className="py-5">
      <CommonBreadcrumb title={t("digital.product_list.product_list")} parent={t("digital.add_product.Digital")} />
      <div className="d-flex justify-content-end text-black w-100">
        <FormGroup>
          <select
            className="form-select"
            name="status"
            required
            value={statusFilter}
            onChange={handleStatusChange}
          >
            <option value="">{t('digital.product_list.status')}</option>
            <option value="Available">Available</option>
            <option value="Unavailable">Unavailable</option>
          </select>
        </FormGroup>
      </div>

      {loading ? (
        <div className="d-flex justify-content-center py-5">
          <Spinner style={{ color: '#ff8084' }} />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="table mt-5 w-full" style={{ minWidth: "1200px" }}>
            <thead>
              <tr>
                <th className="text-uppercase">{t('digital.product_list.product')}</th>
                <th className="text-uppercase">{t('digital.product_list.price')}</th>
                <th className="text-uppercase">{t('digital.product_list.status')}</th>
                <th className="text-uppercase">{t('digital.product_list.file_format')}</th>
                <th className="text-uppercase">{t('digital.product_list.compatibility')}</th>
                <th className="text-uppercase">{t('digital.product_list.created_at')}</th>
                <th className="text-uppercase">{t('digital.product_list.action')}</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts?.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center">{t("no_data_found")}</td>
                </tr>
              ) : (
                filteredProducts?.map((item: any) => (
                  <tr key={item.id}>
                    <td className="d-flex gap-2">
                      <img
                        src={item.images && item.images.length > 0 ? item.images[0] : '/assets/images/download.png'}
                        alt="no image"
                        style={{ width: "50px", height: "50px" }}
                      />
                      <div className="d-flex flex-column">
                        <div>{item.title}</div>
                        <div>{item.SKU}</div>
                      </div>
                    </td>
                    <td className="align-middle">{item.price.toFixed(2)}</td>
                    <td className="align-middle"><span className="badge text-bg-success">{item?.status}</span></td>
                    <td className="align-middle">{item.fileFormat}</td>
                    <td className="align-middle">{(item.compatibility || []).join(", ")}</td>
                    <td className="align-middle">{formatedDate(parseInt(item.createdAt))}</td>
                    <td className="align-middle">
                      <div style={{ display: "flex", justifyContent: "start", gap: "10px" }}>
                        <Link href={`/${lang}/products/digital/digital-add-product?id=${item.id}`}>
                          <span style={{ cursor: "pointer" }}>
                            <i className="fa fa-pencil" style={{ color: "rgb(40, 167, 69)", fontSize: "18px" }} />
                          </span>
                        </Link>
                        <span style={{ cursor: "pointer" }} onClick={() => { setIsDeleteId(item.id); toggleModal(); }}>
                          <i className="fa fa-trash" style={{ color: "#e4566e", fontSize: "18px" }} />
                        </span>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      <Pagination
        count={allProductData?.digitalProducts?.total || 0}
        rowsPerPage={rowsPerPage}
        page={page}
        onPageChange={handlePageChange}
        onRowsPerPageChange={handleRowsPerPageChange}
      />

      <Modal isOpen={modalOpen} toggle={toggleModal} className="modal-dialog-centered">
        <ModalHeader toggle={toggleModal}>Confirm Deletion</ModalHeader>
        <ModalBody>
          Are you sure you want to delete this digital product?
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" onClick={toggleModal}>Cancel</Button>
          <Button color="primary" onClick={handleDeleteDigitalProduct}>Delete</Button>
        </ModalFooter>
      </Modal>
    </div>
  );
};

export default ProductListDigital;
