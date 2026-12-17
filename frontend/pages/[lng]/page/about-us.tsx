import CommonLayout from "../../../components/shop/common-layout";
import LocalLink from "../../../components/LocalLink";
import useStoreText from "../../../components/storefront/useStoreText";

export default function About() {
  const { text } = useStoreText();
  return <CommonLayout title="HighStyle">
    <section className="hs-hero hs-container">
      <div className="hs-hero-copy">
        <h1>HighStyle</h1>
        <p>{text("heroBody")}</p>
        <p>{text("footerNote")}</p>
        <LocalLink className="hs-button" href="/shop">{text("explore")}</LocalLink>
      </div>
      <div className="hs-hero-photo"><img src="/assets/images/about/about_us.jpg" width={1370} height={385} alt="" /></div>
    </section>
  </CommonLayout>;
}
