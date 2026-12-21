import { CountryOptions } from "../../dispatch/Dispatch";
import { useRef, useState } from "react";
import type { DiscoveryFilters } from "../../../../API/shared/discovery";
import { CJ_COUNTRIES } from "../../../../API/shared/cjCatalog.ts";
import { warehouse } from "../../dispatch/policy";
import Icon from "../Icon";
import useStoreText from "../useStoreText";
import styles from "./discovery.module.css";

type Props = {
  physical: boolean;
  filters: DiscoveryFilters;
  onApply: (next: DiscoveryFilters) => void;
};

export default function FilterEditor({ filters, onApply, physical }: Props) {
  const { locale } = useStoreText();
  const ar = locale === "ar";
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const lists = [
    ["terms", ar ? "كلمات البحث" : "Keywords"],
    ["excluded", ar ? "استبعاد" : "Exclude"],
    ["colors", ar ? "الألوان" : "Colours"],
    ["sizes", ar ? "المقاسات" : "Sizes"],
  ] as const;

  function apply(form: HTMLFormElement) {
    const data = new FormData(form);
    const next: DiscoveryFilters = {};
    for (const [field] of lists) {
      const values = String(data.get(field) ?? "").split(/[,،]/).map(value => value.trim()).filter(Boolean);
      if (values.length > (field === "terms" ? 16 : 8) || values.some(value => value.length > 120)) {
        setError(ar ? "اختصر قائمة الكلمات أو الخيارات." : "Use fewer or shorter keywords or options.");
        return;
      }
      if (values.length) next[field] = Array.from(new Set(values));
    }
    for (const field of ["minPrice", "maxPrice", "deliveryDays"] as const) {
      if (data.get(field)) next[field] = Number(data.get(field));
    }
    if (next.maxPrice != null) {
      if (data.has("below")) next.below = true;
      const minimum = next.minPrice ?? 0;
      if (next.maxPrice < minimum || (next.below && next.maxPrice === minimum)) {
        setError(ar ? "أدخل نطاق سعر صالحًا." : "Enter a valid price range.");
        return;
      }
    }
    const origin = warehouse(data.get("cjCountryCode"));
    if (origin) next.cjCountryCode = origin;
    if (data.has("rainproof")) next.rainproof = true;
    dialog.current?.close();
    onApply(next);
  }

  return <>
    <button className={styles.edit} type="button" aria-haspopup="dialog" data-testid="edit-filters"
      onClick={() => { setError(""); dialog.current?.querySelector("form")?.reset(); dialog.current?.showModal(); }}>
      <Icon name="filters" size={20} />{ar ? "الفلاتر" : "Filters"}
    </button>
    <dialog ref={dialog} className={styles.editor} aria-labelledby="filter-title">
      <form key={JSON.stringify(filters)} onSubmit={event => { event.preventDefault(); apply(event.currentTarget); }}>
        <header>
          <h2 id="filter-title">{ar ? "تعديل الفلاتر" : "Edit filters"}</h2>
          <button type="button" onClick={() => dialog.current?.close()} aria-label={ar ? "إغلاق" : "Close"}><Icon name="close" /></button>
        </header>
        <p id="list-help">{ar ? "افصل بين القيم بفاصلة." : "Separate multiple values with commas."}</p>
        <div className={styles.fields}>
          {lists.filter(([field]) => physical || field === "terms" || field === "excluded").map(([field, label]) => <label key={field}>{label}
            <input name={field} dir="auto" aria-describedby="list-help" defaultValue={filters[field]?.join(", ")} maxLength={field === "terms" ? 1950 : 980} />
          </label>)}
          <label>{ar ? "أدنى سعر ($)" : "Min. price ($)"}
            <input name="minPrice" type="number" step="0.01" min="0" max="1000000" inputMode="decimal" defaultValue={filters.minPrice} />
          </label>
          <label>{ar ? "أعلى سعر ($)" : "Max. price ($)"}
            <input name="maxPrice" type="number" step="0.01" min="0" max="1000000" inputMode="decimal" defaultValue={filters.maxPrice} />
          </label>
        </div>
        <label className={styles.check}><input name="below" type="checkbox" defaultChecked={filters.below} />
          {ar ? "أقل من الحد الأعلى حصرًا" : "Exclude the upper price limit"}
        </label>
        {physical && process.env.NEXT_PUBLIC_CJ_ENABLED === "true" && <label>
          {ar ? "بلد الشحن" : "Dispatch country"}
          <select name="cjCountryCode" defaultValue={filters.cjCountryCode ?? ""}>
            <option value="">{ar ? "كل المستودعات" : "All warehouses"}</option>
            <CountryOptions codes={CJ_COUNTRIES} />
          </select>
        </label>}
        {physical && <><label>{ar ? "أقصى مدة للتوصيل بالأيام (0 لليوم)" : "Deliver within days (0 for today)"}
          <input name="deliveryDays" type="number" min="0" max="365" inputMode="numeric" defaultValue={filters.deliveryDays} />
        </label>
        <label className={styles.check}><input name="rainproof" type="checkbox" defaultChecked={filters.rainproof} />
          {ar ? "مقاوم للمطر" : "Rainproof"}
        </label></>}
        {error && <p className={styles.invalid} role="alert">{error}</p>}
        <footer>
          <button type="button" onClick={() => { dialog.current?.close(); onApply({}); }}>{ar ? "مسح الكل" : "Clear all"}</button>
          <button type="submit">{ar ? "عرض النتائج" : "Show results"}</button>
        </footer>
      </form>
    </dialog>
  </>;
}
