import { useEffect, useRef, useState } from "react";
import { copyFor } from "../../gulf/presentation";
import { useExperience } from "../../storefront/Experience";
import useStoreText from "../../storefront/useStoreText";
import { readPhoto, rankPhotos } from "./visualMatch";
import type { Product } from "../../storefront/commerce";
import css from "./discovery.module.css";

type Speech = {
  lang: string;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: () => void;
  onend: () => void;
  start(): void;
  abort(): void;
};

function speechEngine() {
  const host = window as Window & { SpeechRecognition?: new () => Speech; webkitSpeechRecognition?: new () => Speech };
  return host.isSecureContext && (host.SpeechRecognition ?? host.webkitSpeechRecognition);
}

interface MediaProps {
  products: readonly Product[];
  onRank: (scores: Map<string, number> | null) => void;
  onSpeech: (phrase: string) => void;
}

export default function MediaSearch({ products, onRank, onSpeech }: MediaProps) {
  const { locale } = useStoreText();
  const t = copyFor(locale);
  const { track } = useExperience();
  const recorder = useRef<Speech | null>(null);
  const request = useRef(0);
  const upload = useRef<HTMLInputElement>(null);
  const [capable, setCapable] = useState({ voice: false, photo: false });
  const [listening, setListening] = useState(false);
  const [sample, setSample] = useState<Uint8ClampedArray | null>(null);
  const [scanning, setScanning] = useState(false);
  const [found, setFound] = useState(0);
  const [warning, setWarning] = useState("");

  useEffect(() => {
    const network = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    setCapable({
      voice: Boolean(speechEngine()),
      photo: typeof createImageBitmap === "function" && !network?.saveData,
    });
    return () => {
      request.current++;
      const current = recorder.current;
      recorder.current = null;
      current?.abort();
    };
  }, []);

  useEffect(() => {
    onRank(null);
    if (!sample) return;
    const controller = new AbortController();
    setScanning(true);
    void rankPhotos(products, sample, controller.signal).then(scores => {
      if (controller.signal.aborted) return;
      onRank(scores);
      setFound(scores.size);
      setScanning(false);
    });
    return () => controller.abort();
  }, [products, sample, onRank]);

  function speak() {
    const Engine = speechEngine();
    if (!Engine) return;
    if (recorder.current) {
      recorder.current.abort();
      recorder.current = null;
      setListening(false);
      return;
    }
    const fail = () => {
      track("catalog_error");
      setWarning(t("Voice search unavailable. Type your description instead.", "تعذّر استخدام الصوت. اكتب وصفك في خانة البحث."));
      recorder.current = null;
      setListening(false);
    };
    setWarning("");
    try {
      const current = new Engine();
      recorder.current = current;
      current.lang = locale === "ar" ? "ar-SA" : locale;
      current.onresult = event => {
        if (recorder.current !== current) return;
        const phrase = event.results[0]?.[0]?.transcript.trim();
        if (phrase) onSpeech(phrase.slice(0, 100));
      };
      current.onerror = () => { if (recorder.current === current) fail(); };
      current.onend = () => {
        if (recorder.current !== current) return;
        recorder.current = null;
        setListening(false);
      };
      current.start();
      setListening(true);
    } catch { fail(); }
  }

  async function choose(file: File) {
    const id = ++request.current;
    setWarning("");
    setSample(null);
    setScanning(true);
    try {
      const grid = await readPhoto(file);
      if (request.current !== id) return;
      setSample(grid);
      track("catalog_search");
    } catch {
      if (request.current !== id) return;
      setScanning(false);
      track("catalog_error");
      setWarning(t("Choose a readable JPEG, PNG or WebP up to 6 MB.", "اختر صورة سليمة بصيغة JPEG أو PNG أو WebP حتى ٦ ميغابايت."));
    }
  }

  if (!capable.voice && !capable.photo) return null;
  return <div className={css.media}>
    {capable.photo && <>
      <input hidden ref={upload} type="file" accept="image/jpeg,image/png,image/webp"
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void choose(file);
        }} />
      <button type="button" onClick={() => upload.current?.click()}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <path d="M3 7h4l2-3h6l2 3h4v13H3Z"/><circle cx="12" cy="13" r="4"/>
        </svg>
        {t("Photo or screenshot", "صورة أو لقطة شاشة")}
      </button>
      {(sample || scanning) && <button type="button" onClick={() => {
        request.current++;
        setSample(null);
        setScanning(false);
      }}>{t("Remove photo", "إزالة الصورة")}</button>}
    </>}
    {capable.voice && <button type="button" aria-pressed={listening} onClick={speak}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v4"/>
      </svg>
      {listening ? t("Stop listening", "إيقاف الاستماع") : t("Dictate", "إملاء صوتي")}
    </button>}
    <small role="status">
      {listening ? t("Listening…", "أستمع الآن…") : scanning ? t("Comparing photos…", "جارٍ مقارنة الصور…")
        : sample ? found ? t("Ranked by color and layout on this page", "الترتيب حسب اللون والتكوين في هذه الصفحة") + " · " + found + "/" + products.length
          : t("No readable photos on this page. Original order kept.", "لا تتوفر صور قابلة للمقارنة هنا. بقي الترتيب الأصلي.")
        : <>{capable.photo && t("Photos stay on your device. ", "تبقى الصور على جهازك. ")}
          {capable.voice && t("Voice uses your browser’s speech service.", "يستخدم الإملاء خدمة الصوت في متصفحك.")}</>}
    </small>
    {warning && <span role="alert">{warning}</span>}
  </div>;
}
