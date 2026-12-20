import { useState } from "react";
import { useQuery } from "@apollo/client/react";
import { GET_CATEGORY_PRODUCTS, type Product } from "../../GraphQL/Queries/productQueries";
import LocalLink from "../LocalLink";
import { discountedAmount, formatMoney } from "./commerce";
import { nearestAlternative, productFacts } from "./productDetails";
import { useExperience } from "./Experience";
import useStoreText from "./useStoreText";
import css from "./productDetails.module.css";

type Props = { item: Product; size: string; color: string };

export default function ProductComparison({ item, size, color }: Props) {
  const { locale, text } = useStoreText();
  const { track } = useExperience();
  const [open, setOpen] = useState(false);
  const ar = locale === "ar";
  const { data, loading, error } = useQuery(GET_CATEGORY_PRODUCTS, {
    variables: { page: 1, search: "", sort: "featured" }, skip: !open, fetchPolicy: "cache-and-network",
  });
  const catalog = item.__typename === "PhysicalProduct" ? data?.physicalProducts : data?.digitalProducts;
  const other = nearestAlternative<Product>(item, catalog?.products ?? [], size, color);
  function specifications(product: Product) {
    const facts = productFacts(product.tags, locale);
    return [
      [ar ? "السعر" : "Price", formatMoney(discountedAmount(product), locale)],
      [ar ? "الخامات" : "Materials", facts.material], [ar ? "المنشأ" : "Origin", facts.origin],
      [ar ? "الألوان" : "Colours", product.colors?.join(" · ")], [ar ? "المقاسات" : "Sizes", product.sizes?.join(" · ")],
      [ar ? "التوافق" : "Compatibility", product.compatibility?.join(" · ")],
    ] as const;
  }
  const alternative = other && specifications(other);
  return <details className={css.compare} onToggle={event => {
    const expanded = event.currentTarget.open;
    setOpen(expanded);
    if (expanded) track("product_compare");
  }}>
    <summary>{ar ? "قارن بأقرب بديل في الفئة" : "Compare a similar item"}</summary>
    {open && (loading ? <p role="status">{text("loadingProducts")}</p> :
      error ? <p role="alert">{text("loadError")}</p> :
      !other || !alternative ? <p>{ar ? "لا يوجد بديل مطابق لاختياراتك بين المنتجات المميزة." :
        "No matching alternative among the featured items."}</p> :
        <table>
          <caption>{ar ? "أقرب سعر بين المنتجات المميّزة المتاحة في الفئة بحسب اختياراتك." :
            "Closest price among featured items in this category that match your selections."}</caption>
          <thead><tr>
            <th scope="col">{ar ? "المواصفة" : "Feature"}</th>
            <th scope="col"><bdi>{item.title}</bdi></th>
            <th scope="col"><LocalLink href={"/product-details/" + other.id}><bdi>{other.title}</bdi></LocalLink></th>
          </tr></thead>
          <tbody>{specifications(item).map(([label, current], index) => {
            const value = alternative[index][1];
            if (index > 0 && current === value) return null;
            return <tr key={label}>
              <th scope="row">{label}</th><td><bdi>{current || "—"}</bdi></td><td><bdi>{value || "—"}</bdi></td>
            </tr>;
          })}</tbody>
        </table>)}
  </details>;
}
