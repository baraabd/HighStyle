import { CJ_COUNTRIES } from "../../../../API/shared/cjCatalog.ts";
import { region } from "../../dispatch/policy";
import type { DiscoveryFilters } from "../../../../API/shared/discovery";
import Icon from "../Icon";
import useStoreText from "../useStoreText";
import { filterChips, removeChip } from "./filterLabels";
import FilterEditor from "./FilterEditor";
import styles from "./discovery.module.css";

type Props = {
  query: string;
  filters: DiscoveryFilters;
  onSearch: (phrase: string) => void;
  onApply: (filters: DiscoveryFilters) => void;
  onClear: () => void;
  physical: boolean;
};

export default function CatalogSearch({ query, filters, onSearch, onApply, onClear, physical }: Props) {
  const { text, locale } = useStoreText();
  const ar = locale === "ar";
  const chips = filterChips(filters, locale);
  const examples = physical
    ? ar ? ["حذاء جري مقاوم للمطر تحت 120 دولار يصل قبل الجمعة", "قميص أبيض مقاس M"] :
      ["Rainproof running shoes under $120 before Friday", "White shirt size M"]
    : ar ? ["PDF تحت 30 دولار", "بدون فيديو"] : ["PDF under $30", "Without video"];
  return <>
    <div className={styles.search}>
      <form role="search" aria-label={ar ? "بحث في المجموعة" : "Collection search"} onSubmit={event => {
        event.preventDefault();
        onSearch(String(new FormData(event.currentTarget).get("q") ?? "").trim());
      }}>
        <label htmlFor="catalog-query" className="hs-visually-hidden">{text("search")}</label>
        <Icon name="search" />
        <input key={query} id="catalog-query" name="q" type="search" dir="auto" defaultValue={query}
          maxLength={120} placeholder={ar ? "صِف ما تبحث عنه، والسعر وموعد التوصيل" : "Describe the item, your budget and delivery date"} />
        <button type="submit">{ar ? "بحث" : "Search"}</button>
      </form>
      <FilterEditor filters={filters} onApply={onApply} physical={physical} />
    </div>
    {chips.length || query ? <div className={styles.chips}>
      {chips.map(chip => <button key={chip.field + ":" + chip.value} type="button"
        aria-label={text("remove") + " " + chip.label} onClick={() => onApply(removeChip(filters, chip))}>
        <bdi>{chip.label}</bdi><Icon name="close" size={15} />
      </button>)}
      <button type="button" className={styles.reset} data-testid="clear-discovery" onClick={onClear}>{text("clear")}</button>
    </div> : physical && process.env.NEXT_PUBLIC_CJ_ENABLED === "true" ?
      <div className={styles.origins} role="group" aria-labelledby="dispatch-label">
        <span id="dispatch-label"><Icon name="pickup" size={17} />{ar ? "الشحن من" : "Ships from"}</span>
        {CJ_COUNTRIES.map(code => <button key={code} type="button" onClick={() => onApply({ cjCountryCode: code })}>
          {region(code, locale)}
        </button>)}
      </div> : <div className={styles.examples}>
      <span>{ar ? "جرّب" : "Try"}</span>
      {examples.map(example => <button key={example} type="button" onClick={() => onSearch(example)}>{example}</button>)}
    </div>}
  </>;
}
