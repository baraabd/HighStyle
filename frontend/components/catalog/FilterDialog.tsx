import { useRef, useState, type FormEvent } from "react";
import useStoreText from "../storefront/useStoreText";
import Icon from "../storefront/Icon";
import { priceRange, type Filters } from "./catalogState";
import styles from "./Catalog.module.css";

type Props = { filters: Filters; apply: (next: Filters) => void };

export default function FilterDialog({ filters, apply }: Props) {
  const { text } = useStoreText();
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const count = [filters.minPrice, filters.maxPrice, filters.minRating, filters.inStock, filters.onSale]
    .filter(value => value !== false && value !== undefined).length;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const range = priceRange(String(form.get("minPrice")), String(form.get("maxPrice")));
    if (range.error) {
      setError(range.error);
      return;
    }
    dialog.current?.close();
    apply({
      ...range, minRating: Number(form.get("minRating")) || undefined,
      inStock: form.has("inStock"), onSale: form.has("onSale"),
    });
  }

  return <>
    <button className={styles.toggle} type="button" aria-haspopup="dialog" data-testid="catalog-filters"
      onClick={() => { dialog.current?.querySelector("form")?.reset(); dialog.current?.showModal(); }}>
      <Icon name="sliders" size={19} />{text("filters")}{count > 0 && <span>{count}</span>}
    </button>
    <dialog ref={dialog} className={styles.drawer} aria-labelledby="filter-title" onClose={() => setError("")}>
      <form onSubmit={submit} onInput={() => setError("")}>
        <header>
          <h2 id="filter-title">{text("filters")}</h2>
          <button type="button" className="hs-icon-button" aria-label={text("close")} onClick={() => dialog.current?.close()}><Icon name="close" /></button>
        </header>
        <fieldset>
          <legend>{text("priceRange")}</legend>
          <p id="price-hint">{text("priceHint")}</p>
          <div className={styles.priceFields}>
            {(["minPrice", "maxPrice"] as const).map(key =>
              <label key={key}>{text(key)}
                <input type="text" name={key} inputMode="decimal" dir="ltr" maxLength={14}
                  aria-describedby={error ? "price-hint price-error" : "price-hint"}
                  aria-invalid={!!error} defaultValue={filters[key] ?? ""} />
              </label>)}
          </div>
          {error && <div role="alert" id="price-error" className={styles.error}>{text(error)}</div>}
        </fieldset>
        <label className={styles.rating}>{text("rating")}
          <select name="minRating" defaultValue={filters.minRating ?? ""}>
            <option value="">{text("allRatings")}</option>
            {[5, 4, 3, 2, 1].map(score => <option value={score} key={score}>{score} ★ {score < 5 && text("andUp")}</option>)}
          </select>
        </label>
        <fieldset>
          <legend>{text("availability")}</legend>
          {(["inStock", "onSale"] as const).map(key => <label key={key} className={styles.check}>
            <input name={key} type="checkbox" defaultChecked={filters[key]} />{text(key === "onSale" ? "offersOnly" : key)}
          </label>)}
        </fieldset>
        <footer>
          <button type="button" className={styles.reset} onClick={event => {
            const form = event.currentTarget.form;
            if (!form) return;
            for (const input of form.querySelectorAll("input")) {
              if (input.type === "checkbox") input.checked = false;
              else input.value = "";
            }
            const rating = form.querySelector("select");
            if (rating) rating.value = "";
            setError("");
          }}>{text("resetFilters")}</button>
          <button type="submit" className="hs-button" data-testid="apply-filters">{text("applyFilters")}</button>
        </footer>
      </form>
    </dialog>
  </>;
}
