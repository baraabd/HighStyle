import { useState } from "react";
import { useRouter } from "next/router";
import { useQuery } from "@apollo/client";
import { formatMoney, imageSource } from "../storefront/commerce.mjs";
import { copyFor, countries, destination, type Country } from "./presentation";
import { CATALOG, type Item } from "./operations";
import GulfCheckout from "./GulfCheckout";
import css from "./gulf.module.css";

const pageSize = 12;

function ItemDetail({ item, locale, country }: { item: Item; locale: string; country: Country }) {
  const [index, select] = useState(0);
  const t = copyFor(locale);
  const photos = item.images;
  return (
    <article className={css.detail}>
      <div className={css.gallery}>
        <img src={imageSource(photos[index])} alt={item.title} width="720" height="900" referrerPolicy="no-referrer" />
        {photos.length > 1 && <div className={css.thumbs}>
          {photos.map((photo, i) => <button key={photo} aria-pressed={i === index}
            aria-label={t("Image", "صورة") + " " + (i + 1)} onClick={() => select(i)}>
            <img src={imageSource(photo)} alt="" width="60" height="75" loading="lazy" referrerPolicy="no-referrer" />
          </button>)}
        </div>}
      </div>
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
  const t = copyFor(locale);
  const country = destination(router.query.country);
  const names = new Intl.DisplayNames(locale, { type: "region" });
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
            {items.map(item => <button className={css.card} key={item.id} onClick={() => open(country, page, item.id)}>
              <img src={imageSource(item.images[0])} alt="" width="420" height="525" loading="lazy" referrerPolicy="no-referrer" />
              <bdi>{item.title}</bdi>
              <span>{[...item.colors, ...item.sizes].join(" · ")}</span>
              <strong><bdi>{formatMoney(item.unitMinor / item.scale, locale, item.currency)}</bdi></strong>
              {item.availableQuantity === 0 && <span>{t("Sold out", "نفدت الكمية")}</span>}
            </button>)}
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
