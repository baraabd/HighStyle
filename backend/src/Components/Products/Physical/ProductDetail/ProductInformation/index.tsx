import Link from "next/link";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";
import type { PhysicalProduct } from "@/GraphQL/Queries/productQueries";
import { orderMoney } from "@/utils/orderMoney";

export default function ProductInformation({ data }: { data: PhysicalProduct }) {
  const language = useAppSelector(store => store.LangReducer.i18LangStatus);
  const { t } = useTranslation(language);
  return <div className="col-xl-8">
    <section className="product-page-details product-right mb-0">
      <h2>{data.title}</h2>
      <bdi>{data.SKU}</bdi>
      <p>{data.description}</p>
      <dl>
        <dt>{t("physical.product_list.price")}</dt><dd><bdi>{orderMoney({ finalTotal: data.price }, language)}</bdi></dd>
        <dt>{t("physical.addProduct.stockQuantity")}</dt><dd>{data.stockQuantity}</dd>
        <dt>{t("physical.addProduct.deliveryDays")}</dt><dd>{data.deliveryDays ?? t("physical.addProduct.unspecified")}</dd>
        <dt>{t("physical.addProduct.rainproof")}</dt>
        <dd>{data.rainproof == null ? t("physical.addProduct.unspecified") : t(data.rainproof ? "physical.addProduct.yes" : "physical.addProduct.no")}</dd>
        <dt>{t("physical.product_list.colors")}</dt><dd>{data.colors?.join(", ") || "—"}</dd>
        <dt>{t("physical.product_list.sizes")}</dt><dd>{data.sizes?.join(", ") || "—"}</dd>
        <dt>{t("physical.product_list.status")}</dt><dd>{data.status}</dd>
        <dt>{language === "ar" ? "نسبة الخصم" : "Discount"}</dt><dd>{data.discount ?? 0}%</dd>
      </dl>
      <Link href={"/" + language + "/products/physical/add-product?id=" + data.id} className="btn btn-primary">{t("modalTitle.editProduct")}</Link>
    </section>
  </div>;
}
