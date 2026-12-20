"use client";
import { useEffect, useRef, useState } from "react";
import {
  pairedOrigin, previewReady, previewUpdate, type PreviewLocale, type PreviewProduct,
} from "../../../../shared/productPreview";
import styles from "./editor.module.css";

type Props = {
  arabic: boolean;
  locale: PreviewLocale;
  phone: boolean;
  product: PreviewProduct;
  onReady: (ready: boolean) => void;
};

export default function StorefrontFrame({ arabic, locale, phone, product, onReady }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [origin, setOrigin] = useState<string | null>(null);
  const [state, setState] = useState<"connecting" | "ready" | "missing">("connecting");
  const [width, setWidth] = useState(0);
  const [attempt, retry] = useState(0);

  useEffect(() => {
    const target = pairedOrigin(process.env.NEXT_PUBLIC_STOREFRONT_ORIGIN, window.location.origin, 3000);
    setOrigin(target);
    if (!target) { setState("missing"); return; }
    const timer = window.setTimeout(() => setState("missing"), 15000);
    function ready(event: MessageEvent) {
      if (event.origin !== target || event.source !== frame.current?.contentWindow ||
          event.data?.type !== previewReady || event.data?.locale !== locale) return;
      window.clearTimeout(timer);
      setState("ready");
      onReady(true);
    }
    window.addEventListener("message", ready);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("message", ready);
    };
  }, [attempt, locale, onReady]);

  useEffect(() => {
    if (origin && state === "ready") {
      frame.current?.contentWindow?.postMessage({ type: previewUpdate, product }, origin);
    }
  }, [origin, product, state]);

  useEffect(() => {
    const observer = new ResizeObserver(entries => setWidth(entries[0].contentRect.width));
    if (viewport.current) observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);

  const device = phone ? 390 : 1280;
  const scale = width ? Math.min(1, width / device) : 1;
  return <div ref={viewport} className={styles.viewport}>
    {state === "connecting" && <p role="status">{arabic ? "جارٍ فتح المتجر…" : "Opening storefront…"}</p>}
    {state === "missing" && <div role="alert">
      <p>{arabic ? "تعذر الاتصال بالمتجر. تحقق من تشغيله وعناوين المعاينة." :
        "Storefront unavailable. Check that it is running and both preview origins are configured."}</p>
      <button type="button" onClick={() => { setState("connecting"); retry(value => value + 1); }}>
        {arabic ? "إعادة المحاولة" : "Try again"}
      </button>
    </div>}
    {origin && <div dir="ltr" className={styles.screen} style={{
      width: device * scale, height: (phone ? 844 : 960) * scale, display: state === "ready" ? "block" : "none",
    }}>
      <iframe ref={frame} key={attempt} width={device} height={phone ? 844 : 960}
        style={{ transform: "scale(" + scale + ")" }} referrerPolicy="no-referrer"
        title={arabic ? "معاينة صفحة المنتج" : "Product page preview"}
        src={origin + "/" + locale + "/merchant-preview"} />
    </div>}
  </div>;
}
