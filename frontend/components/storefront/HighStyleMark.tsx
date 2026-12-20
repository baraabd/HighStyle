import LocalLink from "../LocalLink";

/** A text-first, original HS monogram. No third-party logo or webfont asset. */
export default function HighStyleMark({ label }: { label?: string }) {
  return <span className="hs-wordmark">
    <span className="hs-mark" aria-hidden="true">HS</span>
    <span className="hs-wordmark-copy">
      <strong><LocalLink href="/" aria-label={label}>HighStyle</LocalLink></strong>
      <small>FASHION / EDITORIAL</small>
    </span>
  </span>;
}
