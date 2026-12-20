import { useMemo, useState } from "react";
import ProductGallery from "../storefront/ProductGallery";
import { useRouter } from "next/router";
import { useQuery } from "@apollo/client/react";
import { formatMoney, imageSource } from "../storefront/commerce";
import { copyFor, countries, destination, type Country } from "./presentation";
import { CATALOG, QUOTES, type Item } from "./operations";
import GulfCheckout from "./GulfCheckout";
import css from "./gulf.module.css";
import { useExperience } from "../storefront/Experience";
import discovery from "../common/Collections/discovery.module.css";

const pageSize = 12;

// A click requests just one product's verified lanes. No quote fan-out per grid.
function DeliveryPreview({ country, item, locale }: { country: Country; item: Item; locale: string }) {
  const { track } = useExperience();
  const t = copyFor(locale);
  const [requested, setRequested] = useState(false);
  const { data, error, loading, refetch } = useQuery(QUOTES, {
    variables: { productId: item.id, country, quantity: 1 },
    skip: !requested, ssr: false, fetchPolicy: "no-cache",
  });
  const fastest = data?.gulfQuotes.slice().sort((a, b) => Number(b.payable) - Number(a.payable)
    || a.daysMax - b.daysMax || a.daysMin - b.daysMin)[0];
  return <div className={discovery.delivery}>
    {!requested || error ? <button type="button" onClick={() => {
      track("catalog_preview");
      if (error) void refetch().catch(() => undefined);
      else setRequested(true);
    }}>{error ? t("Retry estimate", "أعد طلب التقدير") : t("Estimate delivery", "موعد التوصيل المتوقع")}</button>
      : <span role="status">{loading ? t("Checking…", "جارٍ التحقق…") : fastest
        ? <><bdi>{fastest.carrier} · {fastest.daysMin}–{fastest.daysMax}</bdi> {t("days estimated", "أيام تقريبًا")}</>
        : t("No estimate available", "لا يتوفر تقدير")}</span>}
  </div>;
}

function ItemDetail({ item, locale, country }: { item: Item; locale: string; country: Country }) {
  const t = copyFor(locale);
  return (
    <article className={css.detail}>
      <ProductGallery title={item.title} images={item.images} />
      <div className={css.stack}>
        <header>
          <div className={css.caption}><bdi>{item.SKU}</bdi></div>
          <h2 dir="auto">{item.title}</h2>
          <p>{[...item.colors, ...item.sizes].join(" · ")}</p>
          <strong className={css.price}><bdi>{formatMoney(item.unitMinor / item.scale, locale, item.currency)}</bdi></strong>
          <p>{item.availableQuantity > 0
            ? t(`${item.availableQuantity} available`, `المتاح الآن ${item.availableQuantity}`)
            : t("Sold out", "نفدت الكمية")}</p>
        </header>
        {item.description && <details><summary>{t("Product details", "تفاصيل القطعة")}</summary><p dir="auto">{item.description}</p></details>}
        <p>{item.returnable ? t("Request and ship a return within 14 days of delivery.", "اطلب الإرجاع واشحن القطعة خلال ١٤ يومًا من التسليم.")
          : t("Excluded from automatic returns.", "هذه القطعة مستثناة من الإرجاع التلقائي.")}</p>
        {item.availableQuantity > 0 && <GulfCheckout item={item} country={country} locale={locale} />}
      </div>
    </article>
  );
}

export default function GulfCollection({ locale }: { locale: string }) {
  const router = useRouter();
  const { enabled } = useExperience();
  const t = copyFor(locale);
  const country = destination(router.query.country);
  const names = useMemo(() => new Intl.DisplayNames(locale, { type: "region" }), [locale]);
  const page = typeof router.query.page === "string" && /^[1-9]\d{0,4}$/.test(router.query.page) ? Number(router.query.page) : 1;
  const catalog = useQuery(CATALOG, {
    variables: { country, page, limit: pageSize }, fetchPolicy: "no-cache", ssr: false,
    notifyOnNetworkStatusChange: true,
  });
  const items = catalog.data?.gulfCatalog ?? [];
  const selected = items.find(item => item.id === router.query.item);
  function open(nextCountry: Country, nextPage = 1, item?: string) {
    void router.push({ pathname: router.pathname, query: { lng: locale, country: nextCountry, page: nextPage, item } },
      undefined, { shallow: true, scroll: true });
  }
  return (
    <section className={`hs-container ${css.collection}`} dir={locale === "ar" ? "rtl" : "ltr"}>
      <header className={css.heading}>
        <div>
          <span className={css.caption}>{t("From Europe", "من أوروبا")}</span>
          <h1>{t("The Gulf edit", "مختارات الخليج")}</h1>
        </div>
        <label>{t("Deliver to", "وجهة التوصيل")}
          <select value={country} onChange={event => open(destination(event.target.value), page, selected?.id)}>
            {countries.map(code => <option key={code} value={code}>{names.of(code)}</option>)}
          </select>
        </label>
      </header>
      {catalog.loading ? <div role="status" className={css.skeleton}>{t("Loading selection…", "جارٍ تحميل المجموعة…")}</div>
        : catalog.error ? <div role="alert" className={css.notice}>
          {t("This selection is unavailable right now.", "تعذّر تحميل المجموعة الآن.")}
          <button className="hs-text-button" onClick={() => void catalog.refetch().catch(() => undefined)}>{t("Retry", "حاول مجددًا")}</button>
        </div>
        : selected ? <>
          <button className="hs-text-button" onClick={() => open(country, page)}>{t("All pieces", "جميع القطع")}</button>
          <ItemDetail key={country + selected.id} item={selected} locale={locale} country={country} />
        </> : <>
          {!items.length && <p role="status">{t("No more pieces for this destination.", "لا تتوفر قطع أخرى لهذه الوجهة.")}</p>}
          <div className={css.grid}>
            {items.map((item, index) => <div key={country + item.id} className={discovery.gulfCard}>
              <button className={css.card} onClick={() => open(country, page, item.id)}>
                <img src={imageSource(item.images[0])} alt="" width="420" height="525" referrerPolicy="no-referrer"
                  loading={index === 0 ? "eager" : "lazy"} fetchPriority={index === 0 ? "high" : "auto"} />
                <bdi>{item.title}</bdi>
                <span>{[...item.colors, ...item.sizes].join(" · ")}</span>
                <strong><bdi>{formatMoney(item.unitMinor / item.scale, locale, item.currency)}</bdi></strong>
                {item.availableQuantity === 0 && <span>{t("Sold out", "نفدت الكمية")}</span>}
              </button>
              {enabled && item.availableQuantity > 0 && <DeliveryPreview country={country} item={item} locale={locale}/>}
            </div>)}
          </div>
          {(page > 1 || items.length === pageSize) && <nav className={css.actions} aria-label={t("Collection pages", "صفحات المجموعة")}>
            <button disabled={page === 1} className="hs-button hs-button-outline" onClick={() => open(country, page - 1)}>{t("Previous", "السابق")}</button>
            <span>{page}</span>
            <button disabled={items.length < pageSize} className="hs-button hs-button-outline" onClick={() => open(country, page + 1)}>{t("Next", "التالي")}</button>
          </nav>}
        </>}
    </section>
  );
}
