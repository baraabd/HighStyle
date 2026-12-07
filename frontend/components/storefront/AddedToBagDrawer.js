import React, { useEffect, useRef } from "react";
import LocalLink from "../LocalLink";
import Icon from "./Icon";
import { formatMoney, imageSource } from "./commerce.mjs";
import useStoreText from "./useStoreText";

/**
 * Cart feedback only after the backend confirms add-to-cart succeeded.
 * Focus is trapped while open, restored on close, and body scroll is unlocked
 * on unmount. This is purely navigation; payment remains Stripe-hosted.
 */
export default function AddedToBagDrawer({ item, onClose }) {
  const closeRef = useRef(null);
  const panelRef = useRef(null);
  const { text, locale } = useStoreText();
  useEffect(() => {
    if (!item) return;
    const previouslyFocused = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = event => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
      if (event.key === "Tab") {
        const available = Array.from(panelRef.current?.querySelectorAll('button:not([disabled]),a[href],input:not([disabled])') || []);
        if (!available.length) return;
        const first = available[0], last = available[available.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, [item?.id, onClose]);
  if (!item) return null;
  return <div className="hs-added-overlay" data-testid="cart-added-drawer">
    <button className="hs-added-backdrop" type="button" onClick={onClose} aria-label={text("close")}/>
    <aside ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="hs-added-heading" className="hs-added-drawer">
      <div className="hs-added-heading"><h2 id="hs-added-heading">{text("added")}</h2><button ref={closeRef} type="button" aria-label={text("close")} onClick={onClose}><Icon name="remove" size={22} /></button></div>
      <div className="hs-added-item"><img src={imageSource(item.image)} alt="" width="118" height="148" loading="lazy" decoding="async"/><div><h3>{item.title}</h3>{(item.size || item.color) && <p>{[item.size,item.color].filter(Boolean).join(" / ")}</p>}<strong>{formatMoney(item.price * item.quantity, locale)}</strong><p>{text("quantity")}: {item.quantity}</p></div></div>
      <div className="hs-added-actions"><button type="button" className="hs-button hs-button-outline" onClick={onClose}>{text("resume")}</button><LocalLink href="/page/account/cart" className="hs-button">{text("viewBag")}<Icon name="arrow" size={18}/></LocalLink></div>
    </aside>
  </div>;
}
