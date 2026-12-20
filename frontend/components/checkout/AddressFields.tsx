import { useId, useMemo, useState } from "react";
import {
  addressFields, addressIssues, normalizeAddress, postalDigits, suggestedCountries, suggestPostal,
  type AddressField, type AddressIssue, type DeliveryAddress,
} from "../../../API/shared/checkoutAddress.ts";
import Icon from "../storefront/Icon";
import useStoreText from "../storefront/useStoreText";
import { cityOptions } from "./addressOptions";
import css from "./address.module.css";

type Props = {
  value: DeliveryAddress;
  onChange: (address: DeliveryAddress) => void;
  locale: string;
  disabled?: boolean;
  gulf?: boolean;
};

const completion = {
  country: "country-name", city: "address-level2", state: "address-level1",
  postalCode: "postal-code", street: "address-line1", unit: "address-line2",
} as const;
const gulfLimits = { street: 150, city: 70, state: 70, unit: 24, postalCode: 12, country: 2 };

export default function AddressFields({ value, onChange, locale, disabled, gulf = false }: Props) {
  const id = useId();
  const { text } = useStoreText();
  const [touched, setTouched] = useState<Partial<Record<AddressField, boolean>>>({});
  const [notice, setNotice] = useState("");
  const t = (en: string, ar: string, sv: string) => locale === "ar" ? ar : locale === "sv" ? sv : en;
  const countries = useMemo(() => {
    const names = new Intl.DisplayNames(locale, { type: "region" });
    return suggestedCountries.map(code => names.of(code) ?? code);
  }, [locale]);
  const cities = cityOptions(value, locale);
  const issues = addressIssues(value, gulf);
  const digits = postalDigits(value.country);
  const candidate = suggestPostal(value);
  const messages: Record<AddressIssue, string> = {
    required: t("Complete this field.", "أكمل هذا الحقل.", "Fyll i fältet."),
    long: t("Shorten this line.", "اختصر هذا السطر.", "Förkorta raden."),
    format: t("Check the characters here.", "تحقّق من الأحرف هنا.", "Kontrollera tecknen här."),
    postalCode: digits
      ? t(`Use ${digits} digits.`, `استخدم ${digits} أرقام.`, `Ange ${digits} siffror.`)
      : t("Check the postal code for this country.", "تحقّق من صيغة الرمز البريدي لهذه الدولة.", "Kontrollera postnumret för landet."),
    unit: t("Use a unit number such as 12B.", "أدخل رقم الشقة مثل 12B.", "Ange lägenhetsnummer, exempelvis 12B."),
  };
  const label = (field: AddressField) => field === "unit"
    ? t("Apartment / unit (optional)", "رقم الشقة (اختياري)", "Lägenhetsnummer (valfritt)") : text(field);

  function mark(field: AddressField) {
    setTouched(current => ({ ...current, [field]: true }));
  }

  function finish(field: AddressField) {
    mark(field);
    if (issues[field]) return;
    const clean = normalizeAddress(value)[field] ?? "";
    if (clean === (value[field] ?? "")) return;
    onChange({ ...value, [field]: clean });
    setNotice(t("Formatted", "جرى تنسيق", "Formaterat") + " " + label(field));
  }

  function renderField(field: AddressField) {
    if (gulf && field === "country") return null;
    const inputId = id + "-" + field;
    const issue = issues[field];
    const error = issue && messages[issue];
    const postal = field === "postalCode";
    const show = error && (touched[field] || issue !== "required" && (!postal || !digits ||
      value.postalCode.replace(/[ -]/g, "").length >= digits || /[^٠-٩۰-۹０-９0-9 -]/.test(value.postalCode)));
    const progress = postal && digits && !show && value.postalCode && issue === "postalCode";
    return <div key={field} className={css.field}>
      <label htmlFor={inputId}>{label(field)}</label>
      <input id={inputId} name={field} autoComplete={"shipping " + completion[field]}
        dir={postal ? "ltr" : "auto"} inputMode={postal && digits ? "numeric" : "text"}
        list={field === "country" ? id + "-countries" : undefined}
        maxLength={gulf ? gulfLimits[field] : field === "unit" ? 24 : 200}
        required={field !== "unit"} disabled={disabled} value={value[field] ?? ""}
        aria-invalid={Boolean(show)} aria-describedby={show || progress ? inputId + "-hint" : undefined}
        ref={node => { node?.setCustomValidity(error ?? ""); }}
        onChange={event => {
          setNotice("");
          onChange({ ...value, [field]: event.target.value });
        }}
        onBlur={() => finish(field)} onInvalid={() => mark(field)} />
      {show && <small role="alert" id={inputId + "-hint"}>{error}</small>}
      {progress && <span className={css.hint} id={inputId + "-hint"}>{messages.postalCode}</span>}
      {postal && candidate && <button className={css.suggestion} type="button" disabled={disabled}
        onClick={() => onChange({ ...value, postalCode: candidate })}>
        {t("Use", "استخدم", "Använd")} <bdi>{candidate}</bdi>
      </button>}
      {field === "city" && cities.map(option =>
        <button className={css.suggestion} key={option.city} type="button" disabled={disabled}
          onClick={() => {
            onChange({ ...value, ...option });
            setNotice(t("Region filled for", "اكتملت المنطقة لمدينة", "Region ifylld för") + " " + option.city);
          }}>
          <Icon name="plus" size={16} />
          <span>{[option.city, option.state, option.country].filter((part, i, all) => all.indexOf(part) === i).join(" · ")}</span>
        </button>)}
    </div>;
  }

  return <div className={css.container}>
    {!gulf && <datalist id={id + "-countries"}>{countries.map(name => <option key={name} value={name} />)}</datalist>}
    <div className={css.grid}>{addressFields.map(renderField)}</div>
    <div className={css.status} role="status">
      {Object.keys(issues).length === 0 && <><Icon name="check" size={17} />
        {t("Address format checked", "صيغة العنوان صحيحة", "Adressformatet har kontrollerats")}</>}
      {notice && <span>{notice}</span>}
    </div>
  </div>;
}
