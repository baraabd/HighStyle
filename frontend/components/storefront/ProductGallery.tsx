import { useState, type SyntheticEvent } from "react";
import { imageSource, type Product } from "./commerce";
import useStoreText from "./useStoreText";

export function showImageFallback({ currentTarget }: SyntheticEvent<HTMLImageElement>) {
  const fallback = imageSource(null);
  if (currentTarget.getAttribute("src") !== fallback) currentTarget.src = fallback;
}

type GalleryProps = Pick<Product, "title" | "images"> & { discount?: number | null };

// Shared by the storefront and the Gulf checkout. Referrers must never include
// a signed-in shopper's URL or checkout reference when loading supplier photos.
export default function ProductGallery({ title, images, discount }: GalleryProps) {
  const { text } = useStoreText();
  const [index, select] = useState(0);
  const selected = images && index < images.length ? index : 0;
  return <div className="hs-gallery">
    <div className="hs-gallery-main">
      <img src={imageSource(images?.[selected])} alt={title} width="700" height="875"
        referrerPolicy="no-referrer" fetchPriority="high"
        onError={showImageFallback} />
      {discount != null && discount > 0 && <span className="hs-product-badge">−{discount}%</span>}
    </div>
    {images && images.length > 1 && <div className="hs-gallery-thumbs" role="group" aria-label={text("image")}>
      {images.map((path, imageIndex) => <button
        key={path + imageIndex} type="button" aria-pressed={selected === imageIndex}
        aria-label={`${text("image")} ${imageIndex + 1}`} onClick={() => select(imageIndex)}>
        <img src={imageSource(path)} alt="" width="66" height="80" loading="lazy" referrerPolicy="no-referrer" />
      </button>)}
    </div>}
  </div>;
}
