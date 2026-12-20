import { useMutation } from "@apollo/client/react";
import { useRouter } from "next/router";
import { toast } from "react-toastify/unstyled";
import CommonLayout from "../../../components/shop/common-layout";
import LocalLink from "../../../components/LocalLink";
import ProductPage from "../../../components/storefront/ProductPage";
import useCustomer from "../../../components/storefront/useCustomer";
import useStoreText from "../../../components/storefront/useStoreText";
import { readSelection, saveSelection } from "../../../helpers/Compare/selection";
import type { Product } from "../../../GraphQL/Queries/productQueries";
import { ADD_TO_FAVOURITE } from "../../../GraphQL/Mutations/favouriteMutations";

export default function ProductDetails() {
  const { text, locale } = useStoreText();
  const router = useRouter();
  const { customer, ready } = useCustomer();
  const [saveFavourite, { loading }] = useMutation(ADD_TO_FAVOURITE);

  async function favourite(product: Product) {
    if (!ready || loading) return;
    if (!customer) {
      await router.push({ pathname: `/${locale}/page/account/login`, query: { returnTo: router.asPath } });
      return;
    }
    try {
      await saveFavourite({ variables: { userId: customer.id, productId: product.id, productType: product.__typename } });
      await router.push(`/${locale}/page/account/wishlist`);
    } catch {
      toast.error(locale === "ar" ? "تعذر الحفظ. تحقق من قائمة الرغبات." : "Could not save this item. Check your wishlist.");
    }
  }

  function compare(id: string) {
    try {
      saveSelection(localStorage, [id, ...readSelection(localStorage)]);
      void router.push(`/${locale}/page/compare`);
    } catch {
      toast.error(locale === "ar" ? "تعذر حفظ المقارنة في هذا المتصفح." : "This browser cannot save comparisons.");
    }
  }

  return <CommonLayout title={text("description")}>
    <ProductPage>{product => <nav className="hs-confirmation-actions" aria-label={text("details")}>
      <button className="hs-text-button" disabled={!ready || loading} onClick={() => favourite(product)}>
        {locale === "ar" ? "إضافة إلى قائمة الرغبات" : "Add to wishlist"}
      </button>
      <button className="hs-text-button" onClick={() => compare(product.id)}>{text("compareTitle")}</button>
      <LocalLink href={`/page/review?id=${product.id}`} className="hs-text-button">
        {locale === "ar" ? "التقييمات" : "Reviews"}
      </LocalLink>
    </nav>}</ProductPage>
  </CommonLayout>;
}
