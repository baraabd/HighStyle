import { CJ_MAX_VARIANTS } from "../../../API/shared/cjCountries.ts";
import { localTime } from "../account/presentation";
import Icon from "../storefront/Icon";
import useStoreText from "../storefront/useStoreText";
import { dispatchLabel, region, warehouse, type Dispatch } from "./policy";
import css from "./dispatch.module.css";

export function CountryOptions({ codes }: { codes: readonly string[] }) {
  const { locale } = useStoreText();
  return <>{codes.map(code => <option key={code} value={code}>{region(code, locale)}</option>)}</>;
}

type Shipment = { code?: string | null; syncedAt?: string | null };

export function DispatchOrigin({ code, syncedAt }: Shipment) {
  const { locale } = useStoreText();
  const country = warehouse(code);
  if (!country) return null;
  const showTime = syncedAt && Number.isFinite(Date.parse(syncedAt));
  return <span className={css.origin} data-testid="dispatch-origin">
    <Icon name="pickup" size={16} /><span>{dispatchLabel(country, locale)}</span>
    {showTime && <small>{locale === "ar" ? "آخر تحديث للمخزون" : locale === "sv" ? "Lager uppdaterat" : "Stock updated"}{" "}
      <time dateTime={syncedAt}><bdi>{localTime(syncedAt, locale)}</bdi></time>
    </small>}
  </span>;
}

export function DispatchNotice({ dispatch }: { dispatch: Exclude<Dispatch, { kind: "regular" }> }) {
  const { locale } = useStoreText();
  const ar = locale === "ar";
  const blocked = dispatch.kind === "blocked";
  const title = blocked ? (ar ? "قسّم السلة قبل الدفع" : "Separate these items before checkout") :
    (ar ? "طلب تجريبي" : "Test order") + " · " + dispatchLabel(dispatch.country, locale);
  const instructions = {
    mixed: ar ? "احتفظ في السلة بقطع تجريبية من بلد شحن واحد. احفظ القطع الأخرى لوقت لاحق." :
      "Keep test pieces from one dispatch country together. Save the other items for later.",
    limit: ar ? `اختر حتى ${CJ_MAX_VARIANTS} صنفًا مختلفًا. احفظ الباقي لوقت لاحق.` :
      `Choose up to ${CJ_MAX_VARIANTS} different variants. Save the rest for later.`,
    sandbox: ar ? "اختر الوجهة واستخدم بطاقة Stripe تجريبية. لن يُخصم أي مبلغ ولن تُشحن قطع حقيقية." :
      "Choose a destination and use a Stripe test card. No money changes hands and no parcel will be sent.",
  };
  return <div className={css.dispatch} data-blocked={blocked} role="status">
    <Icon name={blocked ? "info" : "box"} size={22} />
    <div>
      <strong>{title}</strong>
      <span>{instructions[blocked ? dispatch.reason : "sandbox"]}</span>
    </div>
  </div>;
}
