import { useRouter } from "next/router";
import { useQuery } from "@apollo/client/react";
import CommonLayout from "../../../components/shop/common-layout";
import LiveCatalog from "../../../components/common/Collections/LiveCatalog";
import useStoreText from "../../../components/storefront/useStoreText";
import { validId } from "../../../components/storefront/checkoutRecovery";
import { SUBCATEGORY } from "../../../GraphQL/Queries/catalogQueries";

export default function ProductList() {
  const { query, isReady } = useRouter();
  const { text } = useStoreText();
  const id = validId(query.id) ? query.id : "";
  const { data, error, refetch, loading } = useQuery(SUBCATEGORY, { variables: { id }, skip: !id });
  const category = data?.subcategory;
  return <CommonLayout title={category?.name ?? text("collection")}>
    {error ? <div className="hs-empty" role="alert">
      <p>{text("loadError")}</p>
      <button className="hs-button" type="button" onClick={() => void refetch()}>{text("retry")}</button>
    </div> : category ? <LiveCatalog subcategory={{
      id, name: category.name, kind: category.type === "Digital" ? "digital" : "physical",
    }} /> : <div className="hs-empty" role="status">{text(loading || !isReady ? "loadingProducts" : "noResults")}</div>}
  </CommonLayout>;
}
