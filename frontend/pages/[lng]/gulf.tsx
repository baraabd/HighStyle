import type { GetServerSidePropsContext } from "next";
import { localeOf } from "../../components/storefront/commerce.mjs";
import CommonLayout from "../../components/shop/common-layout";
import GulfCollection from "../../components/gulf/GulfCollection";
import useStoreText from "../../components/storefront/useStoreText";

export default function GulfPage() {
  const { locale } = useStoreText();
  return (
    <CommonLayout title={locale === "ar" ? "مختارات الخليج" : "The Gulf edit"}>
      <GulfCollection locale={locale} />
    </CommonLayout>
  );
}

export function getServerSideProps({ query }: GetServerSidePropsContext) {
  if (process.env.NEXT_PUBLIC_GULF_ENABLED !== "true") return { notFound: true };
  const candidate = query.checkout_order;
  if (typeof candidate === "string" && /^[a-f0-9]{24}$/i.test(candidate)) {
    const destination = `/${localeOf(query.lng)}/page/account/cart?checkout_order=${candidate}`;
    return { redirect: { destination, permanent: false } };
  }
  return { props: {} };
}
