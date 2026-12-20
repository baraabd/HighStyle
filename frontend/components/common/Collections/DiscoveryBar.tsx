import { useId, useRef, useState } from "react";
import { discoveryQuery, searchLimit, type Discovery } from "../../../../API/shared/catalogDiscovery.ts";
import { copyFor, countries } from "../../gulf/presentation";
import useStoreText from "../../storefront/useStoreText";
import Icon from "../../storefront/Icon";
import { useExperience } from "../../storefront/Experience";
import type { Product } from "../../storefront/commerce";
import MediaSearch from "./MediaSearch";
import css from "./discovery.module.css";

export interface Selection extends Discovery {
  region: string;
  sort: string;
}

interface Props {
  physical: boolean;
  products: readonly Product[];
  initial: Selection;
  onApply: (next: Selection) => void;
  onReset: () => void;
  onRank: (scores: Map<string, number> | null) => void;
}

export default function DiscoveryBar({ physical, products, initial, onApply, onReset, onRank }: Props) {
  const { text, locale } = useStoreText();
  const t = copyFor(locale);
  const { track } = useExperience();
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [values, setValues] = useState(initial);
  const [warning, setWarning] = useState("");
  const names = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(locale, { type: "region" }) : null;
  const choices = new Set(products.flatMap(product => (physical ? product.sizes : product.compatibility) ?? []));
  function update(patch: Partial<Selection>) {
    setValues(previous => ({ ...previous, ...patch }));
    setWarning("");
  }
  return <form className={css.filters} role="search" aria-label={t("Search this collection", "البحث في المجموعة")} onSubmit={event => {
    event.preventDefault();
    const next = {
      ...values, phrase: values.phrase.trim(), fit: values.fit.trim(),
      fastest: values.sort === "fastest" ? values.region : "",
      budget: values.budget ? String(Number(values.budget)) : "",
    };
    if (discoveryQuery(next, physical).length > searchLimit) {
      setWarning(t("Shorten the search or remove one filter.", "اختصر الوصف أو أزل أحد الفلاتر."));
      return;
    }
    track("catalog_search");
    onApply(next);
  }}>
    <div className={css.search}>
      <input type="search" ref={input} dir="auto" value={values.phrase} maxLength={100}
        onChange={event => update({ phrase: event.currentTarget.value })}
        aria-label={text("search")} placeholder={text("searchPlaceholder")} />
      <button type="submit"><Icon name="search" size={19}/>{t("Search", "بحث")}</button>
    </div>
    <MediaSearch products={products} onRank={onRank} onSpeech={phrase => {
      update({ phrase });
      input.current?.focus();
    }}/>
    <div className={css.fields}>
      <label>{physical ? text("chooseSize") : t("Compatible with", "متوافق مع")}
        <input list={id} dir="auto" value={values.fit} maxLength={40} pattern='[^"]*'
          placeholder={t("Any", "الكل")} onChange={event => update({ fit: event.currentTarget.value })}/>
        <datalist id={id}>{[...choices].filter(Boolean).map(value => <option value={value} key={value}/>)}</datalist>
      </label>
      <label>{t("Budget · USD", "الحد الأعلى · دولار")}
        <input type="number" inputMode="decimal" min="0" max="1000000" step="0.01"
          value={values.budget} placeholder={t("No limit", "بلا حد")} onChange={event => update({ budget: event.currentTarget.value })}/>
      </label>
      {physical && <label>{t("Deliver to", "وجهة التوصيل")}
        <select value={values.region} required={values.sort === "fastest"} onChange={event => update({ region: event.currentTarget.value })}>
          <option value="">{t("Select country", "اختر الدولة")}</option>
          {[...countries, "SE", "SY", "US", "GB"].map(code => <option key={code} value={code}>{names?.of(code) ?? code}</option>)}
        </select>
      </label>}
      <label>{text("sort")}
        <select value={values.sort} onChange={event => update({ sort: event.currentTarget.value })}>
          {["featured", "priceLow", "priceHigh", "name"].map(value => <option key={value} value={value}>{text(value)}</option>)}
          {physical && <option value="fastest">{t("Fastest estimated delivery", "الأسرع توصيلًا حسب التقدير")}</option>}
        </select>
      </label>
      <button type="submit">{t("Apply", "تطبيق")}</button>
      <button type="button" className={css.reset} onClick={onReset}>{text("clear")}</button>
    </div>
    {warning && <span role="alert">{warning}</span>}
  </form>;
}
