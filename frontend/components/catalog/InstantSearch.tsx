import { useEffect, useRef, useState } from "react";
import { useQuery } from "@apollo/client/react";
import { useRouter } from "next/router";
import { SEARCH_SUGGESTIONS } from "../../GraphQL/Queries/catalogQueries";
import { discountedAmount, formatMoney, imageSource } from "../storefront/commerce";
import { showImageFallback } from "../storefront/ProductGallery";
import useStoreText from "../storefront/useStoreText";
import Icon from "../storefront/Icon";
import LocalLink from "../LocalLink";
import { readCatalog } from "./catalogState";
import styles from "./Search.module.css";

export default function InstantSearch() {
  const router = useRouter();
  const { text, locale } = useStoreText();
  const input = useRef<HTMLInputElement>(null);
  const submitted = readCatalog(router.query).search;
  const [value, setValue] = useState(submitted);
  const [debounced, setDebounced] = useState("");
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(-1);
  const search = value.trim();
  const expanded = open && !!search;
  const waiting = search !== debounced;
  const { data, loading, error } = useQuery(SEARCH_SUGGESTIONS, {
    variables: { search: debounced }, skip: !expanded || waiting, fetchPolicy: "no-cache",
  });

  function dismiss() {
    setOpen(false);
    setIndex(-1);
  }
  useEffect(() => {
    setValue(submitted);
    dismiss();
  }, [submitted, router.asPath]);
  useEffect(() => {
    if (!expanded) return;
    const timer = window.setTimeout(() => setDebounced(search), 240);
    return () => window.clearTimeout(timer);
  }, [expanded, search]);
  useEffect(() => {
    if (index >= 0) document.getElementById(`match-${index}`)?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const results = waiting || loading || error ? undefined : data;
  const matches = [...(results?.physicalProducts?.products ?? []), ...(results?.digitalProducts?.products ?? [])];
  const selection = matches[index];
  const digital = !results?.physicalProducts?.total && !!results?.digitalProducts?.total;

  return <form className={`hs-search ${styles.search}`} role="search"
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) dismiss(); }}
    onSubmit={event => {
      event.preventDefault();
      dismiss();
      input.current?.blur();
      if (selection) void router.push(`/${locale}/product-details/${selection.id}`);
      else void router.push({ pathname: `/${locale}/shop`, query: { ...(search && { q: search }), ...(digital && { kind: "digital" }) } });
    }}>
    <button type="submit" aria-label={text("search")}><Icon name="search" size={20} /></button>
    <label className="hs-visually-hidden" htmlFor="store-search">{text("search")}</label>
    <input id="store-search" ref={input} role="combobox" autoComplete="off" maxLength={120}
      aria-expanded={expanded} aria-controls={expanded ? "suggestions" : undefined}
      aria-autocomplete="list" aria-activedescendant={selection ? `match-${index}` : undefined}
      placeholder={text("searchHint")} value={value}
      onFocus={() => setOpen(true)}
      onChange={event => { setValue(event.target.value); setIndex(-1); setOpen(true); }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Escape") dismiss();
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        setOpen(true);
        if (!matches.length) return;
        setIndex(event.key === "ArrowDown" ? (index + 1) % matches.length : index <= 0 ? matches.length - 1 : index - 1);
      }} />
    {value && <button type="button" aria-label={text("clearSearch")} onClick={() => {
      setValue(""); dismiss(); input.current?.focus();
    }}><Icon name="close" size={18} /></button>}
    {expanded && <div className={styles.dropdown} onMouseDown={event => event.preventDefault()}>
      <div role="status" className={styles.status}>
        {waiting || loading ? text("loadingProducts") : error ? text("loadError") : matches.length ? text("suggestions") : text("noResults")}
      </div>
      <div id="suggestions" role="listbox" aria-label={text("suggestions")}>
        {matches.map((item, position) => <LocalLink key={item.id} id={`match-${position}`} role="option"
          data-product-id={item.id} aria-selected={position === index} tabIndex={-1}
          href={`/product-details/${item.id}`} onClick={dismiss} className={styles.match}>
          <img width="44" height="56" alt="" src={imageSource(item.images?.[0])} onError={showImageFallback} />
          <bdi>{item.title}</bdi>
          <bdi>{formatMoney(discountedAmount(item), locale)}</bdi>
        </LocalLink>)}
      </div>
      <button type="submit" className={styles.submit} onFocus={() => setIndex(-1)}>
        {text("viewResults")}<Icon name="arrow" size={18} />
      </button>
    </div>}
  </form>;
}
