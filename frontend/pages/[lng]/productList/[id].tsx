import { useRouter } from "next/router";
import { useQuery } from "@apollo/client/react";
import CommonLayout from "../../../components/shop/common-layout";
import LiveCatalog from "../../../components/common/Collections/LiveCatalog";
import useStoreText from "../../../components/storefront/useStoreText";
import { validId } from "../../../components/storefront/checkoutRecovery";
import { DISCOVERY_CATEGORY } from "../../../GraphQL/Queries/discoveryQueries";

export default function ProductList() {
  const { query, isReady } = useRouter();
  const { text } = useStoreText();
  const id = validId(query.id) ? query.id : "";
  const { data, error, loading, refetch } = useQuery(DISCOVERY_CATEGORY, { variables: { id }, skip: !id });
  const sub = data?.subcategory;
  return <CommonLayout title={sub?.name ?? text("collection")}>
    {!isReady || loading ? <p role="status" className="hs-empty">{text("loadingProducts")}</p> :
      error ? <div role="alert" className="hs-empty">{text("loadError")}
        <button type="button" className="hs-button" onClick={() => refetch()}>{text("retry")}</button>
      </div> : !sub ? <p className="hs-empty">{text("noResults")}</p> :
        <LiveCatalog key={sub.id} kind={sub.type === "Digital" ? "digital" : "physical"} title={sub.name} subcategoryId={sub.id} />}
  </CommonLayout>;
}
