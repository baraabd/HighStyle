"use client";
import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "@apollo/client/react";
import ActionDialog from "@/CommonComponents/ActionDialog";
import Spinner from "@/CommonComponents/Spinner";
import { Edit, Trash2 } from "react-feather";
import { toast } from "react-toastify";
import CommonBreadcrumb from "@/CommonComponents/CommonBreadcrumb";
import Pagination, { usePagination } from "@/CommonComponents/Pagination";
import { GET_PHYSICAL_PRODUCT, GET_DIGITAL_PRODUCT, type Listing } from "@/GraphQL/Queries/productQueries";
import { DELETE_PHYSICAL_PRODUCT, DELETE_DIGITAL_PRODUCT } from "@/GraphQL/Mutations/productMutation";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";
import { orderDate, orderMoney } from "@/utils/orderMoney";

export default function ProductList({ digital = false }: { digital?: boolean }) {
  const language = useAppSelector(store => store.LangReducer.i18LangStatus);
  const { t } = useTranslation(language);
  const pager = usePagination();
  const [status, setStatus] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const { data, loading, refetch, error } = useQuery<{ listing: { products: Listing[]; total: number } }>(
    digital ? GET_DIGITAL_PRODUCT : GET_PHYSICAL_PRODUCT, {
      variables: { pagination: { page: pager.page, limit: pager.limit }, status: status || null },
      fetchPolicy: "network-only",
    });
  const [remove, mutation] = useMutation<{ deleteDigitalProduct?: boolean; deletePhysicalProduct?: boolean }>(digital ? DELETE_DIGITAL_PRODUCT : DELETE_PHYSICAL_PRODUCT);
  const list = data?.listing;
  const root = "/" + language + "/products/" + (digital ? "digital/digital-" : "physical/");
  const fields = digital ? ["file_format", "compatibility"] : ["colors", "sizes", "category"];
  const prefix = digital ? "digital.product_list." : "physical.product_list.";
  const title = t(prefix + (digital ? "product_list" : "title"));
  const close = () => setSelected(null);

  async function confirmDelete() {
    if (!selected || mutation.loading) return;
    try {
      const field = digital ? "deleteDigitalProductId" : "deletePhysicalProductId";
      const result = await remove({ variables: { [field]: selected } });
      if (!(digital ? result.data?.deleteDigitalProduct : result.data?.deletePhysicalProduct)) throw new Error(t("toast.error.delete"));
      close();
      if (list?.products.length === 1 && pager.page > 1) pager.setPage(pager.page - 1);
      else await refetch();
      toast.success(language === "ar" ? "تم حذف المنتج" : "Product deleted");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("toast.error.delete"));
    }
  }

  return <section className="py-4">
    <CommonBreadcrumb title={title} parent={t(digital ? "type.digital" : "type.physical")} />
    <div className="d-flex justify-content-end">
      <select className="form-select w-auto" aria-label={t(prefix + "status")} value={status}
        onChange={event => { pager.setPage(1); setStatus(event.currentTarget.value); }}>
        <option value="">{t("physical.product_list.statusFilter")}</option>
        <option value="Available">{t("physical.product_list.statusAvailable")}</option>
        <option value="Unavailable">{t("physical.product_list.statusUnavailable")}</option>
      </select>
    </div>
    {error ? <p role="alert">{error.message}</p> : loading ? <Spinner /> :
      <div className="table-responsive">
        <table className="table mt-4 align-middle">
          <thead><tr>{["product", "price", "status", ...fields, digital ? "created_at" : "createdAt", "action"]
            .map(key => <th key={key}>{t(prefix + key)}</th>)}</tr></thead>
          <tbody>{list?.products.map(item => <tr key={item.id}>
            <td><Link className="d-flex gap-2" href={root + (digital ? "add-product" : "product-detail") + "?id=" + item.id}>
              <img src={item.images?.[0] || "/assets/images/download.png"} width={50} height={50} alt="" loading="lazy" referrerPolicy="no-referrer" />
              <span>{item.title}<br/><bdi>{item.SKU}</bdi></span>
            </Link></td>
            <td><bdi>{orderMoney({ finalTotal: item.price }, language)}</bdi></td>
            <td>{item.status}</td>
            {digital ? <><td>{item.fileFormat}</td><td>{item.compatibility?.join(", ")}</td></> :
              <><td>{item.colors?.join(", ")}</td><td>{item.sizes?.join(", ")}</td><td>{item.category?.name}</td></>}
            <td>{item.createdAt ? orderDate(item.createdAt) : "—"}</td>
            <td>
              {item.cjCountryCode ? <span className="md-studio-status"><bdi>CJ · {item.cjCountryCode}</bdi></span> : <>
              <Link className="btn" aria-label={t("modalTitle.editProduct") + " " + item.title} href={root + "add-product?id=" + item.id}><Edit size={18}/></Link>
              <button type="button" className="btn" aria-label={(language === "ar" ? "حذف " : "Delete ") + item.title} onClick={() => setSelected(item.id)}><Trash2 size={18}/></button>
              </>}
            </td>
          </tr>)}</tbody>
        </table>
        {!list?.products.length && <p role="status">{t("physical.product_list.noDataFound")}</p>}
      </div>}
    <Pagination {...pager} count={list?.total} />
    {selected && <ActionDialog
      title={t("physical.product_list.confirmDeletion")}
      confirm={t("physical.product_list.delete")}
      cancel={t("physical.product_list.cancel")}
      onDismiss={close}
      onConfirm={confirmDelete}
      destructive
    >
      {t("physical.product_list.confirmMessage")}
    </ActionDialog>}
  </section>;
}
