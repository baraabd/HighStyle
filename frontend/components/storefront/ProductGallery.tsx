import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import { imageSource, type Product } from "./commerce";
import { useExperience } from "./Experience";
import Icon from "./Icon";
import css from "./productDetails.module.css";
import useStoreText from "./useStoreText";

export function showImageFallback({ currentTarget }: SyntheticEvent<HTMLImageElement>) {
  const fallback = imageSource(null);
  if (currentTarget.getAttribute("src") !== fallback) currentTarget.src = fallback;
}

type GalleryProps = Pick<Product, "title" | "images"> & { discount?: number | null; model?: string | null };

// Shared by the storefront and the Gulf checkout. Referrers must never include
// a signed-in shopper's URL or checkout reference when loading supplier photos.
export default function ProductGallery({ title, images, discount, model }: GalleryProps) {
  const { text, locale } = useStoreText();
  const { enabled, track } = useExperience();
  const ar = locale === "ar";
  const dialog = useRef<HTMLDialogElement>(null);
  const [zoom, setZoom] = useState(false);
  const [canZoom, setCanZoom] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    setCanZoom(typeof document.createElement("dialog").showModal === "function");
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (!model || !navigator.onLine || connection?.saveData || connection?.effectiveType?.includes("2g") ||
        !document.createElement("a").relList.supports?.("ar")) return;
    const controller = new AbortController();
    void fetch(model, {
      method: "HEAD", signal: controller.signal, credentials: "omit", redirect: "error",
    }).then(response => {
      if (response.ok && response.headers.get("content-type")?.startsWith("model/vnd.usdz+zip") &&
          !controller.signal.aborted) setPreview(model);
    }).catch(() => { /* Keep the image gallery when the optional model is unavailable. */ });
    return () => controller.abort();
  }, [enabled, model]);
  const [index, select] = useState(0);
  const selected = images && index < images.length ? index : 0;
  const source = imageSource(images?.[selected]);
  const label = ar ? "عرض في الواقع المعزز" : "View in AR";
  return <div className={enabled ? "hs-gallery " + css.gallery : "hs-gallery"}>
    <div className="hs-gallery-main">
      <img src={source} alt={title} width="700" height="875"
        referrerPolicy="no-referrer" fetchPriority="high"
        onError={showImageFallback} />
      {discount != null && discount > 0 && <span className="hs-product-badge">−{discount}%</span>}
      {enabled && canZoom && source !== imageSource(null) &&
        <button type="button" className={css.enlarge} aria-haspopup="dialog"
          onClick={() => { dialog.current?.showModal(); track("product_media"); }}>
          <Icon name="plus" size={18} />{ar ? "تكبير الصورة" : "Enlarge image"}
        </button>}
    </div>
    {enabled && preview && preview === model && <a rel="ar" href={preview} aria-label={label}
      className={css.preview} onClick={() => track("product_media")}>
      <img src={source} alt={label} width="44" height="44" referrerPolicy="no-referrer" />
    </a>}
    {enabled && canZoom && <dialog ref={dialog} aria-label={title} className={css.lightbox} onClose={() => setZoom(false)}>
      <div>
        <button type="button" onClick={() => dialog.current?.close()}><Icon name="close" />{ar ? "إغلاق" : "Close"}</button>
        <button type="button" aria-pressed={zoom} onClick={() => setZoom(!zoom)}>{ar ? "تكبير ×٢" : "Zoom 2×"}</button>
      </div>
      <section tabIndex={0} aria-label={text("image")}>
        <img src={source} alt={title} className={zoom ? css.zoomed : undefined}
          loading="lazy" referrerPolicy="no-referrer" onError={showImageFallback} />
      </section>
    </dialog>}
    {images && images.length > 1 && <div className="hs-gallery-thumbs" role="group" aria-label={text("image")}>
      {images.map((path, imageIndex) => <button
        key={path + imageIndex} type="button" aria-pressed={selected === imageIndex}
        aria-label={`${text("image")} ${imageIndex + 1}`} onClick={() => { select(imageIndex); if (enabled) track("product_media"); }}>
        <img src={imageSource(path)} alt="" width="66" height="80" onError={showImageFallback} loading="lazy" referrerPolicy="no-referrer" />
      </button>)}
    </div>}
  </div>;
}
