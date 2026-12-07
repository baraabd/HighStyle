import React, { useState } from "react";
import CommonLayout from "../../../../components/shop/common-layout";
import LocalLink from "../../../../components/LocalLink";
import useCustomer from "../../../../components/storefront/useCustomer";
import useStoreText from "../../../../components/storefront/useStoreText";
import useCheckoutJourney from "../../../../components/storefront/useCheckoutJourney";

export default function Preferences() {
  const { customer, ready } = useCustomer();
  const { text, locale } = useStoreText();
  const { preferences, updatePreferences, preferencesLoading, preferencesSaving } = useCheckoutJourney(customer);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const change = async next => {
    setNotice("");
    setError("");
    try { await updatePreferences(next); setNotice(text("preferencesSaved")); }
    catch { setError(text("preferencesError")); }
  };
  return <CommonLayout title={text("preferencesTitle")}>
    <section className="hs-container hs-page-space hs-preferences-page">
      <div className="hs-page-heading"><span className="hs-eyebrow">HIGHSTYLE / {text("account")}</span><h1>{text("preferencesTitle")}</h1><p>{text("preferencesBody")}</p></div>
      {!ready || (customer && preferencesLoading) ? <p role="status">{text("loadingProducts")}</p> :
      !customer ? <div className="hs-card"><p>{text("signInBagBody")}</p><LocalLink href={"/page/account/login?returnTo=" + encodeURIComponent("/" + locale + "/page/account/preferences")} className="hs-button">{text("signIn")}</LocalLink></div> :
      <div className="hs-card hs-consent-options">
        {notice && <p className="hs-notice hs-notice-success" role="status">{notice}</p>}
        {error && <p className="hs-notice hs-notice-error" role="alert">{error}</p>}
        <label><input type="checkbox" checked={preferences.analytics} disabled={preferencesSaving} onChange={event => change({ analytics: event.target.checked, reminders: preferences.reminders })}/>{text("consentAnalytics")}</label>
        <label><input type="checkbox" checked={preferences.reminders} disabled={preferencesSaving} onChange={event => change({ analytics: preferences.analytics, reminders: event.target.checked })}/>{text("consentReminders")}</label>
        <p>{text("consentNote")}</p>
        <LocalLink href="/page/account/cart" className="hs-back-step">{text("bag")}</LocalLink>
      </div>}
    </section>
  </CommonLayout>;
}

// Dynamic account locale must be known during SSR.
export async function getServerSideProps() { return { props: {} }; }
