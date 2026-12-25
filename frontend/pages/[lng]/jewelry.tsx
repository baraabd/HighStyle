import EuGift from "../../components/storefront/EuGift";
import { useState } from "react";
import type { GetServerSidePropsContext } from "next";
import CommonLayout from "../../components/shop/common-layout";
import useStoreText from "../../components/storefront/useStoreText";
import styles from "../../styles/jewelry.module.css";

type Review = {
  sku: string;
  stars: number;
  material: string;
  size: string;
  alt: string;
  photo: string;
};
type Page = { reviews: Review[]; unavailable: boolean };
export async function getServerSideProps({ res }: GetServerSidePropsContext) {
  if (process.env.NEXT_PUBLIC_EU_STUDIO !== "true") return { notFound: true };
  res.setHeader("Cache-Control", "private, no-store");
  try {
    const result = await fetch("http://127.0.0.1:4070/published-reviews", {
      redirect: "error",
      signal: AbortSignal.timeout(2500),
    });
    if (!result.ok) throw Error("Unavailable");
    const reviews: Review[] = await result.json();
    return {
      props: {
        reviews: reviews.filter((review) =>
          /^data:image\/(png|jpeg|webp);base64,/.test(review.photo),
        ),
        unavailable: false,
      },
    };
  } catch {
    return { props: { reviews: [], unavailable: true } };
  }
}
export default function Jewelry({ reviews, unavailable }: Page) {
  const { locale } = useStoreText();
  const t = (en: string, ar: string, sv: string) =>
    locale === "ar" ? ar : locale === "sv" ? sv : en;
  const [text, setText] = useState(""),
    [font, setFont] = useState("serif"),
    [inner, setInner] = useState(true);
  const [size, setSize] = useState(""),
    [material, setMaterial] = useState(""),
    [diameter, setDiameter] = useState("17");
  const limit = inner ? 18 : 24;
  const count = Array.from(
    new Intl.Segmenter().segment(text.normalize().trim()),
  ).length;
  const invalid = count > limit || /[^\p{L}\p{M}\p{N} .&’'-]/u.test(text);
  const title = t("Jewelry studio", "استوديو المجوهرات", "Smyckesateljé");
  const visible = reviews.filter(
    (r) => (!size || r.size === size) && (!material || r.material === material),
  );
  const filters = [
    ["size", t("Size", "المقاس", "Storlek"), size, setSize],
    ["material", t("Material", "الخامة", "Material"), material, setMaterial],
  ] as const;
  return (
    <CommonLayout title={title}>
      <div className={styles.studio}>
        <h1>{title}</h1>
        <section className={styles.editor}>
          <div className={styles.macro}>
            <div
              dir="auto"
              className={styles.band}
              style={{ fontFamily: font }}
            >
              {invalid ? "…" : text || "◇"}
            </div>
          </div>
          <div>
            <h2>
              {t("Preview your engraving", "عاين النقش", "Förhandsvisa gravyr")}
            </h2>
            <label>
              {t("Inscription", "النص", "Text")}
              <input
                dir="auto"
                value={text}
                maxLength={96}
                aria-invalid={invalid}
                onChange={(e) => setText(e.target.value)}
              />
            </label>
            <output aria-live="polite">
              {count} / {limit}{" "}
              {invalid &&
                t(
                  "Check length or characters",
                  "تحقق من الطول والمحارف",
                  "Kontrollera längd och tecken",
                )}
            </output>
            <label>
              {t("Position", "الموضع", "Placering")}
              <select
                value={inner ? "in" : "out"}
                onChange={(e) => setInner(e.target.value === "in")}
              >
                <option value="in">{t("Inside", "داخلي", "Insida")}</option>
                <option value="out">{t("Outside", "خارجي", "Utsida")}</option>
              </select>
            </label>
            <label>
              {t("Typeface", "الخط", "Typsnitt")}
              <select value={font} onChange={(e) => setFont(e.target.value)}>
                <option value="serif">Serif</option>
                <option value="cursive">Script</option>
                <option value="sans-serif">Minimal</option>
              </select>
            </label>
            <label>
              {t(
                "Inner diameter (mm)",
                "القطر الداخلي (مم)",
                "Innerdiameter (mm)",
              )}
              <input
                type="number"
                step=".1"
                min="12"
                max="26"
                value={diameter}
                onChange={(e) => setDiameter(e.target.value)}
              />
            </label>
            <output>
              {t(
                "Approximate EU size",
                "المقاس الأوروبي التقريبي",
                "Ungefärlig EU-storlek",
              )}{" "}
              ·{" "}
              {Number(diameter) >= 12 && Number(diameter) <= 26
                ? Math.round(Number(diameter) * Math.PI)
                : "—"}
            </output>
          </div>
        </section>
        <EuGift t={t} />
        <h2>
          {t(
            "Photos from verified purchases",
            "صور من مشتريات موثّقة",
            "Bilder från verifierade köp",
          )}
        </h2>
        <div className={styles.filters}>
          {filters.map(([key, label, value, change]) => (
            <label key={key}>
              {label}
              <select value={value} onChange={(e) => change(e.target.value)}>
                <option value="">{t("All", "الكل", "Alla")}</option>
                {Array.from(new Set(reviews.map((r) => r[key]))).map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <p role="status">
          {unavailable
            ? t(
                "Gallery temporarily unavailable",
                "المعرض غير متاح مؤقتاً",
                "Galleriet är tillfälligt stängt",
              )
            : visible.length
              ? String(visible.length)
              : t(
                  "No matching photos yet",
                  "لا توجد صور مطابقة بعد",
                  "Inga matchande bilder ännu",
                )}
        </p>
        <div className={styles.gallery}>
          {visible.map((r, i) => (
            <figure key={i}>
              <img
                loading="lazy"
                src={r.photo}
                alt={r.alt}
                width="320"
                height="320"
              />
              <figcaption>
                {r.sku} · {r.material} · {r.size} · {r.stars}/5
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </CommonLayout>
  );
}
