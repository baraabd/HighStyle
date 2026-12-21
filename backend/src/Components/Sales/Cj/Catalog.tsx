import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, RefreshCw } from "react-feather";
import { orderMoney } from "@/utils/orderMoney";
import { time } from "../Gulf/format";
import { CJ_MARKUP_LIMIT, countries, cjRetailCents, syncing, toBasisPoints } from "./actions";
import { countryName, phase } from "./format";
import type { Overview, Panel } from "./operations";
import styles from "./cj.module.css";

export default function Catalog({ runs, t, locale, execute }: Panel & Pick<Overview, "runs">) {
  const [country, setCountry] = useState<string>(countries[0]);
  const [markup, setMarkup] = useState("30");
  const [trending, setTrending] = useState(true);
  const markupBps = toBasisPoints(markup);
  const running = runs.some(run => syncing(run.status));
  const price = (cents: number) => orderMoney({ currency: "USD", finalTotal: cents / 100 }, locale);
  return <section className={styles.catalog}>
    <form className={styles.panel} onSubmit={event => {
      event.preventDefault();
      if (running || markupBps == null) return;
      const data = new FormData(event.currentTarget);
      void execute("sync", { country, markupBps, trending, page: Number(data.get("page")), keyword: String(data.get("keyword") ?? "").trim() });
    }}>
      <h2>{t("استيراد المنتجات", "Import products")}</h2>
      <p>{t("اختر مستودع الشحن. ستظهر الأصناف المتوفرة في المتجر بعد المزامنة.", "Choose a shipping origin. In-stock variants appear in the store after sync.")}</p>
      <fieldset className={styles.origins}>
        <legend>{t("بلد المستودع", "Warehouse country")}</legend>
        <div>{countries.map(code =>
          <label key={code}><input type="radio" name="country" value={code} checked={country === code} onChange={() => setCountry(code)} />
            <span><bdi>{code}</bdi>{countryName(code, locale)}</span>
          </label>)}</div>
      </fieldset>
      <div className={styles.controls}>
        <label>{t("كلمة البحث (اختياري)", "Keyword (optional)")}
          <input type="search" name="keyword" maxLength={80} placeholder={t("مثال: حقيبة", "e.g. handbag")} />
        </label>
        <label>{t("صفحة المورّد", "Supplier page")}
          <input required type="number" dir="ltr" name="page" min="1" max="1000" defaultValue="1" />
        </label>
      </div>
      <label className={styles.check}><input type="checkbox" checked={trending} onChange={event => setTrending(event.target.checked)} />
        {t("المنتجات الرائجة فقط", "Trending products only")}
      </label>
      <div className={styles.price}>
        <label>{t("نسبة الزيادة على التكلفة", "Markup on cost")} (%)
          <input type="number" required dir="ltr" min="0" max={CJ_MARKUP_LIMIT / 100} step="0.01" value={markup} aria-invalid={markupBps == null}
            onChange={event => setMarkup(event.target.value)} />
        </label>
        <output aria-live="polite">{markupBps == null ? t("أدخل نسبة بين 0 و200%.", "Enter a percentage from 0 to 200.") :
          <>
            <span>{t("مثال التكلفة", "Sample cost")} · <bdi>{price(1000)}</bdi></span>
            <strong>{t("سعر البيع", "Retail price")} · <bdi>{price(cjRetailCents(1000, markupBps))}</bdi></strong>
          </>}
        </output>
      </div>
      <p>{t("مزامنة الصفحة تحدّث الأسعار والمخزون للمنتجات المطابقة أيضًا.", "Syncing a page also updates prices and stock for matching listings.")}</p>
      <button className={styles.primary} type="submit" disabled={running || markupBps == null}>
        <RefreshCw size={17} aria-hidden />{running ? t("المزامنة قيد التنفيذ", "Sync in progress") : t("مزامنة الصفحة", "Sync this page")}
      </button>
    </form>
    <div className={styles.panel}>
      <div className={styles.spread}>
        <h2>{t("آخر المزامنات", "Recent syncs")}</h2>
        <Link href={"/" + locale + "/merchant"}>{t("كتالوج التاجر", "Merchant catalog")}<ArrowUpRight size={15} aria-hidden /></Link>
      </div>
      {runs.length === 0 ? <p>{t("بعد أول مزامنة ستجد هنا عدد المنتجات والصفحات المتاحة من المورّد.", "After your first sync, check here for the product count and available supplier pages.")}</p> :
        <ol className={styles.history}>{runs.map(run => <li key={run.id}>
          <div className={styles.spread}>
            <strong>{countryName(run.country, locale)} {run.keyword && <>· <bdi>{run.keyword}</bdi></>}</strong>
            <span className={run.errorCode ? styles.alert : styles.tag}>{phase(run.status, t)}</span>
          </div>
          <div className={styles.spread}>
            <span>{t("الصفحة", "Page")} <bdi>{run.page}{run.totalPages ? " / " + run.totalPages : ""}</bdi></span>
            <bdi>{time(run.updatedAt, locale)}</bdi>
          </div>
          {run.status === "DONE" && <span>{t("المنتجات", "Products")} · {run.count} / {t("الأصناف", "Variants")} · {run.variants}</span>}
          {run.errorCode && <bdi className={styles.alert}>{run.errorCode}</bdi>}
        </li>)}</ol>}
    </div>
  </section>;
}
