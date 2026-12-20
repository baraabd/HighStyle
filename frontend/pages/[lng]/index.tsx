import { useRouter } from "next/router";
import styles from "../../components/catalog/Campaign.module.css";
import Head from "next/head";
import Header from "../../components/storefront/StoreHeader";
import Footer from "../../components/storefront/StoreFooter";
import LiveCatalog from "../../components/common/Collections/LiveCatalog";
import LocalLink from "../../components/LocalLink";
import Icon from "../../components/storefront/Icon";
import useStoreText from "../../components/storefront/useStoreText";
import { supportedLocales } from "../../components/storefront/commerce";

export async function getStaticPaths() {
  return { paths: supportedLocales.map(lng => ({ params: { lng } })), fallback: false };
}

export async function getStaticProps() {
  return { props: {} };
}

export default function Storefront() {
  const { text } = useStoreText();
  const { query } = useRouter();
  const campaign = !query.q;
  return <>
    <Head><title>{`HighStyle | ${text("physical")}`}</title><meta name="description" content={text("heroBody")} /></Head>
    <Header />
    <main id="main-content" tabIndex={-1}>
      {campaign && <section className={styles.campaign} aria-labelledby="hero-title">
        <img src="/assets/images/home-banner/maison.webp" alt="" width="2172" height="724" fetchPriority="high" />
        <div className={`hs-container ${styles.content}`}>
          <div className={styles.copy}>
            <span>{text("campaignLine")}</span>
            <h1 id="hero-title">{text("campaignTitle")}</h1>
            <div className={styles.actions}>
              <a href="#collection" className="hs-button">{text("browse")}<Icon name="arrow" size={19} /></a>
              <LocalLink href="/shop?sale=1">{text("viewOffers")}</LocalLink>
            </div>
          </div>
        </div>
      </section>}
      <LiveCatalog home={campaign} />
    </main>
    <Footer />
  </>;
}
