import React from "react";
import { checkoutProgress } from "./checkoutFlow.mjs";

export default function CheckoutProgress({ current, onBack, text }) {
  return <ol className="hs-steps hs-checkout-progress" aria-label={text("checkout")} data-testid="checkout-progress">
    {checkoutProgress(current).map(step => <li key={step.key} className={step.active ? "is-current" : step.complete ? "is-complete" : ""} aria-current={step.active ? "step" : undefined}>
      {step.complete && onBack ? <button type="button" className="hs-progress-button" onClick={() => onBack(step.number)} aria-label={text("backStep") + ": " + text(step.key)}><span aria-hidden="true">✓</span><span>{text(step.key)}</span></button> :
        <span className="hs-progress-label"><span className="hs-progress-number" aria-hidden="true">{step.complete ? "✓" : step.number}</span><span>{text(step.key)}</span></span>}
    </li>)}
  </ol>;
}
