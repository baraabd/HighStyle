import { useRef } from "react";
import LocalLink from "../LocalLink";
import Icon from "./Icon";
import { showImageFallback } from "./ProductGallery";
import useStoreText from "./useStoreText";
import styles from "./ProductCard.module.css";

type MediaProps = {
  title: string;
  path: string;
  photos: string[];
  index: number;
  select: (source: string) => void;
  discount: number | null;
  available: boolean;
};

export default function ProductCardMedia({ title, path, photos, index, select, discount, available }: MediaProps) {
  const { text } = useStoreText();
  const strip = useRef<HTMLDivElement>(null);

  function step(direction: number) {
    const next = (index + direction + photos.length) % photos.length;
    select(photos[next]);
    strip.current?.children[next]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  return <>
    <div className={styles.media}>
      <LocalLink href={path} className={styles.photo} aria-label={`${text("details")}: ${title}`}>
        <img src={photos[index]} alt={title} width="520" height="650"
          loading="lazy" referrerPolicy="no-referrer" onError={showImageFallback} />
      </LocalLink>
      {discount != null && discount > 0 &&
        <bdi dir="ltr" data-testid="discount-badge" className={styles.discount}>−{discount}%</bdi>}
      {!available && <span className={styles.unavailable}>{text("soldOut")}</span>}
      {photos.length > 1 && <>
        <button type="button" className={styles.previous} onClick={() => step(-1)}
          aria-label={`${text("previous")} · ${text("image")} · ${title}`}>
          <Icon name="arrow" size={18} />
        </button>
        <button type="button" className={styles.next} onClick={() => step(1)}
          aria-label={`${text("next")} · ${text("image")} · ${title}`}>
          <Icon name="arrow" size={18} />
        </button>
      </>}
    </div>
    {photos.length > 1 &&
      <div ref={strip} className={styles.strip} role="group" aria-label={`${text("image")} · ${title}`}>
        {photos.map((src, position) => (
          <button type="button" key={src} data-testid="thumbnail"
            aria-label={`${text("image")} ${position + 1} ${text("of")} ${photos.length}`}
            aria-pressed={index === position} onClick={() => select(src)}>
            <img src={src} alt="" width="36" height="45"
              loading="lazy" referrerPolicy="no-referrer" onError={showImageFallback} />
          </button>
        ))}
      </div>}
  </>;
}
