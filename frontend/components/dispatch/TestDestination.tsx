import { CountryOptions } from "./Dispatch";
import { cjDestinations, cjSandboxAddress } from "../../../API/shared/cjCountries.ts";
import { emptyAddress, type DeliveryAddress } from "../../../API/shared/checkoutAddress.ts";
import useStoreText from "../storefront/useStoreText";
import { destination } from "./policy";
import css from "./dispatch.module.css";

type Props = { address: DeliveryAddress; disabled: boolean; change: (address: DeliveryAddress) => void };

export default function TestDestination({ address, disabled, change }: Props) {
  const { locale } = useStoreText();
  const ar = locale === "ar";
  const selected = destination(address.country);
  return <div className={css.destination}>
    <label>{ar ? "وجهة الشحن التجريبية" : "Test shipping destination"}
      <select name="country" required disabled={disabled} value={selected ?? ""} autoComplete="off"
        onChange={event => {
          const country = destination(event.currentTarget.value);
          change(country ? cjSandboxAddress(country) : emptyAddress);
        }}>
        <option value="">{ar ? "اختر البلد" : "Select country"}</option>
        <CountryOptions codes={cjDestinations} />
      </select>
    </label>
    <div role="status">
      <small>{ar ? "نستخدم عنوانًا وهميًا لمحاكاة الشحن." : "Shipping uses a fictional test address."}</small>
      {selected && <address dir="ltr">{address.street}<br />{address.postalCode} {address.city}, {address.country}</address>}
    </div>
  </div>;
}
