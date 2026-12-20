import { useId, useRef } from "react";
import { useExperience } from "./Experience";
import Icon from "./Icon";
import useStoreText from "./useStoreText";

export default function DisplaySettings() {
  const { locale } = useStoreText();
  const { display, changeDisplay } = useExperience();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const ar = locale === "ar";
  const label = ar ? "إعدادات العرض" : "Display settings";
  const themes = {
    system: ar ? "حسب الجهاز" : "Device",
    light: ar ? "فاتح" : "Light",
    dark: ar ? "داكن" : "Dark",
  };
  return <>
    <button className="hs-icon-button" type="button" aria-label={label} title={label}
      aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" width="21" height="21" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor" />
      </svg>
    </button>
    <dialog className="hs-display" ref={dialog} aria-labelledby={title}>
      <form method="dialog">
        <div className="hs-display-heading">
          <h2 id={title}>{label}</h2>
          <button className="hs-icon-button" aria-label={ar ? "إغلاق" : "Close"}><Icon name="close" /></button>
        </div>
        <fieldset>
          <legend>{ar ? "الألوان" : "Colour scheme"}</legend>
          {(["system", "light", "dark"] as const).map(theme => <label key={theme}>
            <input type="radio" name="theme" checked={display.theme === theme}
              onChange={() => changeDisplay({ ...display, theme })} />{themes[theme]}
          </label>)}
        </fieldset>
        <label className="hs-density">
          <input type="checkbox" checked={display.density === "compact"} onChange={event =>
            changeDisplay({ ...display, density: event.target.checked ? "compact" : "regular" })} />
          {ar ? "تقليل المسافات بين المنتجات" : "Compact product spacing"}
        </label>
        <button className="hs-button">{ar ? "تم" : "Done"}</button>
      </form>
    </dialog>
  </>;
}
