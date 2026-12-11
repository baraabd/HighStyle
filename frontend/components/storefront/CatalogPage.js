import React from "react";
import CommonLayout from "../shop/common-layout";
import LiveCatalog from "../common/Collections/LiveCatalog";
import useStoreText from "./useStoreText";
export default function CatalogPage() {
  const { text } = useStoreText();
  return <CommonLayout title={text("shop")}><LiveCatalog showKinds /></CommonLayout>;
}
