import { useLazyQuery, useMutation, useQuery } from "@apollo/client/react";
import { useRouter } from "next/router";
import { toast } from "react-toastify/unstyled";
import CommonLayout from "../../../../components/shop/common-layout";
import LocalLink from "../../../../components/LocalLink";
import useCustomer from "../../../../components/storefront/useCustomer";
import useStoreText from "../../../../components/storefront/useStoreText";
import useAddToCart from "../../../../components/storefront/useAddToCart";
import { formatMoney, imageSource } from "../../../../components/storefront/commerce";
import { GET_FAVOURITE_PRODUCT, type Favourite } from "../../../../GraphQL/Queries/favouriteQueries";
import { PRODUCT_BY_ID } from "../../../../GraphQL/Queries/productQueries";
import { REMOVE_FAVOURITE } from "../../../../GraphQL/Mutations/favouriteMutations";

export default function Wishlist() {
  const { customer, ready } = useCustomer();
  const { text, locale } = useStoreText();
  const router = useRouter();
  const { data, loading, error, refetch } = useQuery(GET_FAVOURITE_PRODUCT, {
    variables: { userId: customer?.id ?? "" }, skip: !customer, fetchPolicy: "network-only",
  });
  const [remove, { loading: removing }] = useMutation(REMOVE_FAVOURITE);
  const [load, { loading: checking }] = useLazyQuery(PRODUCT_BY_ID, { fetchPolicy: "network-only" });
  const { add, busyId, error: addError } = useAddToCart();
  const busy = removing || checking || !!busyId;
  const title = text("wishlist");

  async function removeItem(item: Favourite) {
    if (!customer || busy) return;
    try {
      await remove({ variables: { userId: customer.id, productId: item.productId._id, productType: item.productType } });
      await refetch();
      toast.success(text("favouriteRemoved"));
    } catch { toast.error(text("loadError")); }
  }

  async function addItem(item: Favourite) {
    if (!customer || busy) return;
    // The favourites response has no stock or discount. Resolve these only when buying.
    const id = item.productId._id;
    try {
      const result = await load({ variables: { id } });
      const product = item.productType === "DigitalProduct" ? result.data?.digitalProduct : result.data?.physicalProduct;
      if (!product || result.error) { toast.error(text("unavailable")); return; }
      if (product.sizes?.length || product.colors?.length) {
        await router.push(`/${locale}/product-details/${id}`);
      } else {
        await add(product, { kind: item.productType === "DigitalProduct" ? "digital" : "physical" });
      }
    } catch { toast.error(text("addError")); }
  }

  return <CommonLayout title={title}>
    <section className="hs-container hs-page-space">
      <div className="hs-page-heading"><h1>{title}</h1><p>{text("latestPrice")}</p></div>
      {addError && <p role="alert">{addError}</p>}
      {!ready || loading ? <div role="status" className="hs-spinner" /> : !customer ?
        <LocalLink className="hs-button" href={`/page/account/login?returnTo=/${locale}/page/account/wishlist`}>{text("signIn")}</LocalLink> :
        error ? <button className="hs-button" onClick={() => refetch()}>{text("retry")}</button> :
        !data?.getFavourites?.length ? <p>{text("emptyWishlist")}</p> :
        <div className="hs-product-grid">{data.getFavourites.map(item => {
          const product = item.productId;
          const path = `/product-details/${product._id}`;
          return <article className="hs-product-card" key={item._id}>
            <LocalLink className="hs-product-photo" href={path}>
              <img src={imageSource(product.images?.[0])} alt={product.title ?? text("image")} width={520} height={650} loading="lazy" />
            </LocalLink>
            <div className="hs-product-info">
              <h2><LocalLink href={path}>{product.title}</LocalLink></h2>
              <p>{formatMoney(product.price, locale)}</p>
              <button className="hs-button hs-button-outline hs-card-button" onClick={() => addItem(item)}
                disabled={busy || product.status !== "Available"}>
                {text(product.status !== "Available" ? "soldOut" : product.colors?.length || product.sizes?.length ? "choose" : "add")}
              </button>
              <button className="hs-text-button" disabled={busy} onClick={() => removeItem(item)}>{text("removeWishlist")}</button>
            </div>
          </article>;
        })}</div>}
      <LocalLink className="hs-button" href="/shop">{text("backShop")}</LocalLink>
    </section>
  </CommonLayout>;
}
