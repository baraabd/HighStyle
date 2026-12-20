import { useEffect, useState } from "react";
import type { Preferences, Suggestion } from "../../../API/Domain/account";
import LocalLink from "../LocalLink";
import type { Copy } from "../gulf/presentation";
import { useExperience } from "../storefront/Experience";
import type { AccountClient } from "./client";
import css from "./account.module.css";

type Props = { client: AccountClient; t: Copy };

function Picks({ client, t }: Props) {
  const [picks, setPicks] = useState<Suggestion[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    void client.suggestions(controller.signal).then(result => {
      if (!controller.signal.aborted) setPicks(result);
    }).catch(() => undefined);
    return () => controller.abort();
  }, [client]);
  if (!picks.length) return null;
  return <section className={css.picks}>
    <h3>{t("From categories you bought", "من الفئات التي اشتريت منها")}</h3>
    {picks.map(pick => <LocalLink key={pick.id} href={`/product-details/${pick.id}`}><bdi>{pick.title}</bdi></LocalLink>)}
  </section>;
}

export default function Subscriptions({ client, t }: Props) {
  const { track } = useExperience();
  const [values, setValues] = useState<Preferences>();
  const [state, setState] = useState<"loading" | "ready" | "saving" | "saved" | "failed">("loading");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState("loading");
    void client.settings(controller.signal).then(data => {
      if (controller.signal.aborted) return;
      setValues(data);
      setState("ready");
    }).catch(() => {
      if (!controller.signal.aborted) setState("failed");
    });
    return () => controller.abort();
  }, [client, retry]);

  async function change(key: keyof Preferences, value: boolean) {
    setState("saving");
    try {
      setValues(await client.change(key, value));
      setState("saved");
      track("account_preference");
    } catch {
      setState("failed");
      track("account_error");
    }
  }

  const options = [
    ["deliveryUpdates", t("Shipment emails", "رسائل الشحن"),
      t("Get parcel updates. Payment receipts stay on.", "تلقَّ تحديثات الطرود. تستمر إيصالات الدفع في كل الأحوال.")],
    ["recommendations", t("Recommendations", "التوصيات"),
      t("Use recent purchases to suggest items here.", "استخدم مشترياتي الأخيرة لاقتراح منتجات هنا.")],
    ["personalizedAds", t("Personalized ads", "الإعلانات المخصّصة"),
      t("Allow purchase categories for advertising. No ad network is connected.",
        "السماح باستخدام فئات مشترياتي للإعلانات. لا توجد شبكة إعلانية متصلة حاليًا.")],
  ] as const;

  return <section className={css.panel}>
    <h2>{t("Subscriptions & privacy", "الاشتراكات والخصوصية")}</h2>
    {values && options.map(([key, title, body]) => <label key={key} className={css.option}>
      <span><strong>{title}</strong><small>{body}</small></span>
      <input type="checkbox" role="switch" checked={values[key]} disabled={state === "saving" || state === "loading"}
        onChange={event => void change(key, event.currentTarget.checked)} />
    </label>)}
    <span role="status" className={css.note}>
      {state === "loading" && t("Loading settings…", "جارٍ تحميل الإعدادات…")}
      {state === "saving" && t("Saving…", "جارٍ الحفظ…")}
      {state === "saved" && t("Saved to your account.", "حُفظت التفضيلات في حسابك.")}
    </span>
    {state === "failed" && <div role="alert">
      {t("Unable to verify your settings.", "تعذّر التحقق من إعداداتك.")}
      <button type="button" className={css.action} onClick={() => setRetry(value => value + 1)}>{t("Reload", "إعادة التحميل")}</button>
    </div>}
    {values?.recommendations && (state === "ready" || state === "saved") && <Picks client={client} t={t} />}
  </section>;
}
