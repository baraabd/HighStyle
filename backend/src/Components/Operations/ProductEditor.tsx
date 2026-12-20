"use client";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@apollo/client/react";
import { Monitor, Smartphone, X } from "react-feather";
import { discountedMinor } from "../../../../API/shared/catalogMoney";
import { validEdit, type PageEdit } from "../../../../API/shared/productPage";
import type { PreviewLocale } from "../../../../shared/productPreview";
import { editionQuery, initialEdit, previewProduct, publishEdition, type Edition } from "./productEdition";
import StorefrontFrame from "./StorefrontFrame";
import styles from "./editor.module.css";

type Props = {
  id: string;
  arabic: boolean;
  onClose: () => void;
  onPublished: () => void;
};

export default function ProductEditor({ id, arabic, onClose, onPublished }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { data, error, loading, refetch } = useQuery(editionQuery, {
    variables: { id }, fetchPolicy: "no-cache", notifyOnNetworkStatusChange: true,
  });
  const product = data?.merchantPhysicalProduct;
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return <dialog ref={dialog} className={styles.editor} aria-labelledby="hs-edition-title"
    dir={arabic ? "rtl" : "ltr"} onCancel={event => {
      event.preventDefault();
      dialog.current?.querySelector<HTMLButtonElement>("[data-dismiss]")?.click();
    }}>
    {loading || error || !product ? <section className={styles.message}>
      <h2 id="hs-edition-title">{arabic ? "محرر المنتج" : "Product editor"}</h2>
      {loading ? <p role="status">{arabic ? "تحميل بيانات المنتج…" : "Loading product…"}</p> :
        <><p role="alert">{arabic ? "تعذر تحميل هذا المنتج." : "This product could not be loaded."}</p>
          <button type="button" onClick={() => void refetch().catch(() => undefined)}>{arabic ? "إعادة المحاولة" : "Retry"}</button></>}
      <button type="button" data-dismiss onClick={onClose}>{arabic ? "إغلاق" : "Close"}</button>
    </section> : <EditionForm arabic={arabic} product={product} onClose={onClose} onPublished={onPublished}
      reload={() => void refetch().catch(() => undefined)} />}
  </dialog>;
}

type FormProps = Omit<Props, "id"> & { product: Edition; reload: () => void };

function EditionForm({ product, arabic, reload, onPublished, onClose }: FormProps) {
  const tr = (ar: string, en: string) => arabic ? ar : en;
  const [locale, setLocale] = useState<PreviewLocale>(arabic ? "ar" : "en");
  const [phone, setPhone] = useState(true);
  const [ready, setReady] = useState(false);
  const [original, compare] = useState(false);
  const baseline = initialEdit(product);
  const [draft, setDraft] = useState<PageEdit>(baseline);
  const [percent, setPercent] = useState(String(baseline.discount));
  const [publish, { loading, error }] = useMutation(publishEdition);
  const edit = { ...draft, discount: percent.trim() ? Number(percent) : NaN };
  const valid = validEdit(edit, product.images?.length ?? 0);
  const dirty = JSON.stringify(edit) !== JSON.stringify(baseline);
  const active = original || !valid ? baseline : edit;
  const item = previewProduct(product, active, locale);
  const discounted = discountedMinor(item.price, item.discount);
  const title = locale === "ar" ? "titleAr" : "titleEn";
  const story = locale === "ar" ? "storyAr" : "storyEn";
  const money = new Intl.NumberFormat(arabic ? "ar" : "en", { style: "currency", currency: "USD" });
  const unsaved = () => !dirty || window.confirm(tr("تجاهل التعديلات غير المنشورة؟", "Discard unpublished changes?"));
  function restore() {
    setDraft(baseline);
    setPercent(String(baseline.discount));
    compare(false);
  }
  async function submit() {
    if (!ready || !dirty || !valid || original || loading) return;
    if (!window.confirm(tr("تطبيق النصوص والصورة والخصم على هذا المنتج؟", "Apply copy, cover and discount to this product?"))) return;
    try {
      const result = await publish({ variables: { id: product.id, input: edit } });
      if (result.data?.publishProductPage.id === product.id) onPublished();
    } catch {
      // Apollo exposes the error below and preserves the local draft.
    }
  }

  return <>
    <header className={styles.toolbar}>
      <div><small dir="ltr">HIGHSTYLE · {item.SKU}</small>
        <h2 id="hs-edition-title">{tr("تصميم صفحة المنتج", "Product page editor")}</h2></div>
      <button type="button" data-dismiss disabled={loading} onClick={() => { if (unsaved()) onClose(); }}
        aria-label={tr("إغلاق", "Close")}><X size={20} /></button>
    </header>
    <div className={styles.workbench}>
      <div className={styles.settings}>
        <div className={styles.switches} role="group" aria-label={tr("لغة الصفحة", "Page language")}>
          {(["ar", "en"] as const).map(value => <button key={value} type="button" lang={value}
            aria-pressed={locale === value} onClick={() => {
              if (value !== locale) { setReady(false); setLocale(value); }
            }}>{value === "ar" ? "العربية" : "English"}</button>)}
        </div>
        <fieldset disabled={original || loading}>
          <label>{tr("عنوان المنتج", "Product title")}
            <input lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} maxLength={160} placeholder={product.title}
              value={draft[title]} onChange={event => setDraft({ ...draft, [title]: event.target.value })} /></label>
          <label>{tr("الوصف", "Description")}
            <textarea lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} rows={4} maxLength={4000}
              placeholder={product.description ?? ""} value={draft[story]}
              onChange={event => setDraft({ ...draft, [story]: event.target.value })} /></label>
          <p>{tr("اترك الحقل فارغًا لاستخدام نص الكتالوج.", "Empty fields use the original catalog copy.")}</p>
          {(product.images?.length ?? 0) > 1 && <div>
            <strong>{tr("صورة الغلاف", "Cover image")}</strong>
            <div className={styles.photos}>{product.images?.map((picture, position) =>
              picture?.startsWith("/uploads/") && !/\.\.|\\|%2e|%2f|%5c/i.test(picture) ?
                <button key={position} type="button" aria-pressed={draft.cover === position}
                  onClick={() => setDraft({ ...draft, cover: position })}>
                  <img src={picture} alt={tr("صورة ", "Photo ") + (position + 1)} />
                </button> : null)}</div>
          </div>}
          <label>{tr("الخصم لكل اللغات (%)", "Discount in all languages (%)")}
            <input type="number" dir="ltr" min={0} max={100} step="any" value={percent}
              aria-invalid={!valid} onChange={event => setPercent(event.target.value)} /></label>
        </fieldset>
        {!valid && <p role="alert">{tr("أدخل نسبة بين ٠ و١٠٠.", "Enter a discount from 0 to 100.")}</p>}
        <div className={styles.price} aria-live="polite">
          <span>{tr("سعر البيع", "Selling price")}</span>
          {item.discount > 0 && <del><bdi>{money.format(item.price)}</bdi></del>}
          <strong><bdi>{discounted === null ? "—" : money.format(discounted / 100)}</bdi></strong>
        </div>
        {discounted !== null && discounted < 50 && <p role="status">{tr(
          "الحد الأدنى لإجمالي الطلب ٠٫٥٠ دولار. قد يحتاج المشتري إلى إضافة منتج آخر.",
          "Checkout requires a USD 0.50 order total. Customers may need another item.",
        )}</p>}
        <p>{product.status === "Available" ? tr("يشمل النشر السعر المعروض في المتجر.", "Publishing changes the storefront price.") :
          tr("سيبقى المنتج مخفيًا إلى أن تُغيّر حالة التوفر.", "This listing stays hidden until its availability changes.")}</p>
        {error && <div role="alert">
          <p>{tr("تعذّر النشر. قد تكون بيانات المنتج تغيّرت. راجع النسخة الحالية.", "Publication failed. Check whether the product has changed.")}</p>
          <button type="button" onClick={() => { if (unsaved()) reload(); }}>{tr("إعادة تحميل المنتج", "Reload product")}</button>
        </div>}
        <div className={styles.actions}>
          <button type="button" disabled={!dirty || loading} onClick={() => { if (unsaved()) restore(); }}>{tr("إعادة ضبط", "Reset")}</button>
          <button type="button" className={styles.publish} onClick={() => void submit()}
            disabled={!dirty || !valid || !ready || original || loading || discounted === null}>
            {loading ? tr("جارٍ الحفظ…", "Saving…") : tr("نشر التعديلات", "Publish changes")}
          </button>
        </div>
      </div>
      <section className={styles.canvas} aria-label={tr("المعاينة", "Preview")}>
        <div className={styles.controls}>
          <div className={styles.switches} role="group" aria-label={tr("الجهاز", "Device")}>
            <button type="button" aria-pressed={phone} onClick={() => setPhone(true)}><Smartphone size={16} />{tr("هاتف", "Phone")}</button>
            <button type="button" aria-pressed={!phone} onClick={() => setPhone(false)}><Monitor size={16} />{tr("حاسوب", "Desktop")}</button>
          </div>
          <button type="button" aria-pressed={original} onClick={() => compare(!original)}>
            {original ? tr("عرض المسودة", "Show draft") : tr("عرض الأصل", "Show original")}</button>
        </div>
        <StorefrontFrame key={locale} arabic={arabic} locale={locale} phone={phone} product={item} onReady={setReady} />
      </section>
    </div>
  </>;
}
