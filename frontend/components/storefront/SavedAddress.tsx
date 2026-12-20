import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import type { Address } from "../../GraphQL/Queries/orderQueries";
import { copyFor } from "../gulf/presentation";
import { readAddress } from "./checkoutContext";
import useCheckoutContext from "./useCheckoutContext";
import styles from "./checkout.module.css";

type Props = {
  customerId: string;
  address: Address;
  setAddress: Dispatch<SetStateAction<Address>>;
  locale: string;
  disabled: boolean;
};

export default function SavedAddress({ customerId, address, setAddress, locale, disabled }: Props) {
  const t = copyFor(locale);
  const { data, failed } = useCheckoutContext(customerId, "last");
  const applied = useRef(false);
  useEffect(() => {
    const saved = readAddress(data);
    if (!saved || applied.current) return;
    applied.current = true;
    if (!disabled) setAddress(current => Object.values(current).some(Boolean) ? current : saved);
  }, [data, disabled, setAddress]);
  if (failed) return <p role="status">{t("Enter your shipping address manually.", "أدخل عنوان التوصيل يدويًا.")}</p>;
  const saved = readAddress(data);
  if (!saved) return null;
  const active = Object.entries(address).every(([key, value]) => saved[key as keyof Address] === value);
  return <div className={styles.saved}>
    <span role="status">{active
      ? t("Your last paid order’s address is filled in. Edit it below.", "ملأنا عنوان آخر طلب مدفوع. يمكنك تعديله أدناه.")
      : t("Previous delivery", "عنوان التوصيل السابق")} · <bdi>{saved.city}</bdi></span>
    {!active && <button className="hs-text-button" type="button" disabled={disabled}
      onClick={() => setAddress(saved)}>{t("Use this address", "استخدم هذا العنوان")}</button>}
  </div>;
}
