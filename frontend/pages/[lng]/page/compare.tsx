import { useEffect, useState } from "react";
import { useQuery } from "@apollo/client/react";
import CommonLayout from "../../../components/shop/common-layout";
import LocalLink from "../../../components/LocalLink";
import ProductCard from "../../../components/storefront/ProductCard";
import useStoreText from "../../../components/storefront/useStoreText";
import useAddToCart from "../../../components/storefront/useAddToCart";
import { PRODUCT_BY_ID } from "../../../GraphQL/Queries/productQueries";
import { readSelection, saveSelection } from "../../../helpers/Compare/selection";

type ItemProps = {
  id: string;
  remove: (id: string) => void;
} & Pick<ReturnType<typeof useAddToCart>, "add" | "busyId">;

function ComparedItem({ id, remove, add, busyId }: ItemProps) {
  const { text } = useStoreText();
  const { data, error, loading, refetch } = useQuery(PRODUCT_BY_ID, {
    variables: { id }, fetchPolicy: "cache-and-network",
  });
  const product = data?.physicalProduct ?? data?.digitalProduct;
  return <div>
    {error ? <button className="hs-button" onClick={() => refetch()}>{text("retry")}</button>
      : product ? <>
        <ProductCard product={product} kind={product.__typename === "DigitalProduct" ? "digital" : "physical"} add={add} busyId={busyId} />
        <p>{product.description}</p>
      </> : loading ? <div role="status" className="hs-skeleton-card"><div /></div> : <p>{text("productMissing")}</p>}
    <button className="hs-text-button" onClick={() => remove(id)}>{text("remove")}</button>
  </div>;
}

export default function Compare() {
  const { text } = useStoreText();
  const [ids, setIds] = useState<string[] | null>(null);
  const [limit, setLimit] = useState(4);
  const { add, busyId, error } = useAddToCart();
  useEffect(() => {
    try { setIds(readSelection(localStorage)); }
    catch { setIds([]); }
  }, []);

  function remove(id: string) {
    const next = ids?.filter(item => item !== id) ?? [];
    setIds(next);
    try { saveSelection(localStorage, next); }
    catch { /* Continue comparing even if the device denies storage. */ }
  }

  return <CommonLayout title={text("compareTitle")}>
    <section className="hs-container hs-page-space">
      <div className="hs-page-heading"><h1>{text("compareTitle")}</h1></div>
      {error && <p role="alert">{error}</p>}
      {ids === null ? <div role="status" className="hs-spinner" /> :
        !ids.length ? <p>{text("compareEmpty")}</p> : <>
          <div className="hs-product-grid">
            {ids.slice(0, limit).map(id => <ComparedItem key={id} id={id} remove={remove} add={add} busyId={busyId} />)}
          </div>
          {limit < ids.length && <button className="hs-button" onClick={() => setLimit(limit + 4)}>{text("next")}</button>}
        </>}
      <LocalLink href="/shop" className="hs-button hs-button-outline">{text("backShop")}</LocalLink>
    </section>
  </CommonLayout>;
}
