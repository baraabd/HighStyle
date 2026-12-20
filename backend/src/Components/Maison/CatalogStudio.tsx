"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@apollo/client/react";
import { Edit3, Image, Monitor, Plus, Search } from "react-feather";
import { GET_USER, type Me } from "@/GraphQL/Queries/userQueries";
import { availableUnits, merchantAccess } from "@/utils/merchantCatalog";
import { orderMoney } from "@/utils/orderMoney";
import { discountedMinor } from "../../../../API/shared/catalogMoney";
import { GET_MERCHANT_PHYSICAL_PRODUCTS, MERCHANT_AI_STATUS } from "@/GraphQL/Queries/maisonMerchantQueries";
import OperationsBoard from "../Operations/OperationsBoard";
import ProductEditor from "../Operations/ProductEditor";
import styles from "../Operations/workspace.module.css";

export default function CatalogStudio() {
  const language = usePathname()?.split("/")[1] || "en";
  const ar = language === "ar";
  const tr = (arabic: string, english: string) => ar ? arabic : english;
  const [page, setPage] = useState(1);
  const [term, setTerm] = useState("");
  const [search, setSearch] = useState("");
  const [inStock, setStock] = useState(false);
  const [selected, select] = useState("");
  const [notice, setNotice] = useState("");
  const account = useQuery<Me>(GET_USER, { fetchPolicy: "cache-first" });
  const { canAdd, canEdit, canView } = merchantAccess(account.error ? null : account.data?.me);
  const ai = useQuery(MERCHANT_AI_STATUS, { skip: !canAdd });
  const catalog = useQuery(GET_MERCHANT_PHYSICAL_PRODUCTS, {
    skip: !canView, fetchPolicy: "network-only", notifyOnNetworkStatusChange: true,
    variables: { pagination: { page, limit: 12 }, search: search || null, inStock },
  });
  const add = "/" + language + "/products/physical/add-product";
  const result = catalog.error ? undefined : catalog.data?.merchantPhysicalProducts;
  const products = (result?.products ?? []).filter(product => product !== null)
    .map(product => ({ ...product, units: availableUnits(product) }));
  const refresh = () => void catalog.refetch().catch(() => undefined);

  if (account.loading && !account.data) return <p role="status">{tr("جارٍ التحقق من الحساب…", "Checking access…")}</p>;
  if (!canView) return <main className={styles.panel} dir={ar ? "rtl" : "ltr"}>
    <h1>{tr("بوابة التاجر", "Merchant portal")}</h1>
    <p role="alert">{tr("يلزم حساب شركة لديه صلاحية المنتجات.", "A company account with product permissions is required.")}</p>
    <Link href="/auth/login">{tr("تسجيل الدخول", "Sign in")}</Link>
  </main>;

  return <main className={styles.workspace} dir={ar ? "rtl" : "ltr"}>
    <header className={styles.hero}>
      <div><small dir="ltr">HIGHSTYLE / MERCHANT</small>
        <h1>{tr("استوديو المنتجات", "Product studio")}</h1>
        <p>{tr("حرّر صفحة المنتج وعاين السعر قبل النشر.", "Edit the product page and preview prices before publishing.")}</p>
      </div>
      <nav aria-label={tr("قائمة التاجر", "Merchant navigation")}>
        <Link href={"/" + language + "/dashboard"}>{tr("الإدارة", "Dashboard")}</Link>
        {canAdd && <Link href={add}><Plus size={16} />{tr("إضافة منتج", "Add product")}</Link>}
        {canAdd && !ai.error && ai.data?.merchantProductAiEnabled && <Link href={add + "?mode=ai"}>
          <Image size={16} />{tr("إنشاء بالذكاء الاصطناعي", "Create with AI")}</Link>}
      </nav>
    </header>
    <OperationsBoard arabic={ar} />
    <section className={styles.panel} aria-labelledby="merchant-catalog">
      <div className={styles.tools}>
        <h2 id="merchant-catalog" className={styles.heading}>{tr("الكتالوج", "Catalog")} <bdi>{result?.total ?? "—"}</bdi></h2>
        <form role="search" onSubmit={event => {
          event.preventDefault();
          setPage(1);
          setSearch(term.trim());
        }}>
          <input type="search" maxLength={120} value={term} onChange={event => setTerm(event.target.value)}
            aria-label={tr("بحث باسم المنتج أو الرمز", "Search by title or SKU")} placeholder={tr("اسم المنتج أو SKU", "Product title or SKU")} />
          <button type="submit"><Search size={16} />{tr("بحث", "Search")}</button>
        </form>
        <button type="button" aria-pressed={inStock} onClick={() => { setPage(1); setStock(!inStock); }}>
          {tr("المتوفر فقط", "In stock only")}</button>
        {(term || inStock || search) && <button type="button" onClick={() => {
          setPage(1); setTerm(""); setSearch(""); setStock(false);
        }}>{tr("إعادة ضبط", "Reset")}</button>}
      </div>
      {result && !catalog.loading && <div className={styles.summary}>
        <span>{tr("في هذه الصفحة", "On this page")}</span>
        <span>{tr("منتجات متوفرة", "Available products")} <bdi>{products.filter(item => item.units > 0).length} / {products.length}</bdi></span>
        <span>{tr("وحدات متاحة", "Free units")} <bdi>{products.reduce((sum, item) => sum + item.units, 0)}</bdi></span>
      </div>}
      {notice && <p role="status" className={styles.success}>{notice}</p>}
      {catalog.error ? <div role="alert">{tr("تعذّر تحميل الكتالوج.", "Catalog unavailable.")}
        <button type="button" onClick={refresh}>{tr("إعادة المحاولة", "Retry")}</button></div> :
        catalog.loading ? <p role="status">{tr("جارٍ تحميل المنتجات…", "Loading products…")}</p> :
        !products.length ? <p role="status">{tr("لا توجد منتجات مطابقة.", "No matching products.")}</p> :
        <div className={styles.grid}>{products.map(product => {
          const image = product.images?.find(path => path?.startsWith("/uploads/") && !/\.\.|\\|%2e|%2f|%5c/i.test(path));
          const { units } = product;
          const cents = discountedMinor(product.price, product.discount ?? 0);
          return <article className={styles.product} key={product.id}>
            <div className={styles.portrait}>
              {image ? <img src={image} alt={product.title} loading="lazy" /> : <span aria-hidden="true">HS</span>}
              {!!product.discount && <b dir="ltr">−{product.discount}%</b>}
            </div>
            <div className={styles.details}>
              <small><bdi>{product.SKU}</bdi> · {product.category?.name}</small>
              <h3 dir="auto">{product.title}</h3>
              <div className={styles.facts}>
                <strong><bdi>{cents === null ? "—" : orderMoney({ finalTotal: cents / 100, currency: "USD" }, language)}</bdi></strong>
                <span data-empty={!units}>{units ? tr("المتاح ", "In stock ") + units : tr("غير متوفر", "Unavailable")}</span>
              </div>
              {canEdit && <div className={styles.actions}>
                <button type="button" onClick={() => { setNotice(""); select(product.id); }}><Monitor size={16} />
                  {tr("تصميم ومعاينة", "Edit & preview")}</button>
                <Link aria-label={tr("تعديل بيانات ", "Edit details for ") + product.title} href={add + "?id=" + encodeURIComponent(product.id)}>
                  <Edit3 size={16} /></Link>
              </div>}
            </div>
          </article>;
        })}</div>}
      {!catalog.loading && result && result.totalPages > 1 && <div className={styles.pager}>
        <button type="button" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>{tr("السابق", "Previous")}</button>
        <bdi>{page} / {result.totalPages}</bdi>
        <button type="button" disabled={page >= result.totalPages} onClick={() => setPage(value => value + 1)}>{tr("التالي", "Next")}</button>
      </div>}
    </section>
    {selected && canEdit && <ProductEditor id={selected} arabic={ar} onClose={() => select("")} onPublished={() => {
      select("");
      setNotice(tr("تم حفظ صفحة المنتج والخصم.", "Product page and discount saved."));
      refresh();
    }} />}
  </main>;
}
