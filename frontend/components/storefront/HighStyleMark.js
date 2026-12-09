import React from "react";

/** A text-first, original HS monogram. No third-party logo or webfont asset. */
export default function HighStyleMark() {
  return <>
    <span className="hs-mark" aria-hidden="true">HS</span>
    <span className="hs-wordmark-copy">
      <strong>HighStyle</strong>
      <small>FASHION / EDITORIAL</small>
    </span>
  </>;
}
