import React from "react";
import { useRouter } from "next/router";
import { supportedLocales, localeOf } from "../../storefront/commerce.mjs";
export default function Currency() {
  const router = useRouter();
  return <li className="mobile-setting"><label>Language <select value={localeOf(router.query.lng)} onChange={event => router.push({ pathname: router.pathname, query: { ...router.query, lng: event.target.value } })}>{supportedLocales.map(language => <option key={language} value={language}>{language.toUpperCase()}</option>)}</select></label><span>USD</span></li>;
}
