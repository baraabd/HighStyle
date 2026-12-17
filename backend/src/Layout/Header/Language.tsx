import { languageNames, languages, type AdminLanguage } from "@/app/i18n/settings";
import { useRouter } from "next/navigation";

export default function Language({ current }: { current: AdminLanguage }) {
  const router = useRouter();
  function changeLanguage(code: string) {
    if (!Object.hasOwn(languageNames, code) || code === current) return;
    const { pathname, search, hash } = window.location;
    router.push(pathname.replace(/^\/[a-z]{2}(?=\/|$)/, `/${code}`) + search + hash);
  }
  return <select value={current} aria-label={current === "ar" ? "اللغة" : "Language"}
    className="md-language" onChange={event => changeLanguage(event.currentTarget.value)}>
    {languages.map(code => <option key={code} lang={code} value={code}>{languageNames[code]}</option>)}
  </select>;
}
