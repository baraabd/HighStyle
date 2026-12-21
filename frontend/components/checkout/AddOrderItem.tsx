import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@apollo/client/react";
import { discountedMinor } from "../../../API/shared/catalogMoney.ts";
import type { Order } from "../../GraphQL/Queries/orderQueries";
import LocalLink from "../LocalLink";
import { nextAttempt } from "../gulf/presentation";
import { validId } from "../storefront/checkoutRecovery";
import { availableUnits, checkoutDestination, formatMoney, imageSource } from "../storefront/commerce";
import useRecovery from "../storefront/useRecovery";
import useStoreText from "../storefront/useStoreText";
import { remainingSeconds } from "./orderWindow";
import { ADD_ITEM, ADD_ON_OPTIONS, type Option } from "./postPurchaseOperations";
import { postPurchaseText } from "./postPurchaseText";
import css from "./postPurchase.module.css";

type Props = { order: Order; customerId: string; busy: boolean; setBusy: (busy: boolean) => void };

function Variant({ name, label, options }: { name: string; label: string; options?: string[] | null }) {
  if (!options?.length) return null;
  return <label>{label}
    <select name={name} defaultValue={options.length === 1 ? options[0] : ""} required>
      <option value="" disabled>—</option>
      {options.map(value => <option key={value} value={value}>{value}</option>)}
    </select>
  </label>;
}

function price(product: Option) {
  return discountedMinor(product.price, product.discount ?? 0);
}

export default function AddOrderItem({ order, customerId, busy, setBusy }: Props) {
  const { text, locale } = useStoreText();
  const copy = postPurchaseText(locale);
  const recovery = useRecovery(customerId);
  const [add] = useMutation(ADD_ITEM);
  const [term, setTerm] = useState("");
  const [criteria, setCriteria] = useState({ search: "", page: 1 });
  const [selection, setSelection] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  const attempt = useRef<ReturnType<typeof nextAttempt> | null>(null);
  const { data, loading, error, refetch } = useQuery(ADD_ON_OPTIONS, {
    variables: criteria, fetchPolicy: "no-cache", skip: recovery.blocked,
  });

  useEffect(() => {
    if (criteria.search === term.trim()) return;
    const timeout = setTimeout(() => setCriteria({ search: term.trim(), page: 1 }), 250);
    return () => clearTimeout(timeout);
  }, [term, criteria.search]);

  const searching = loading || criteria.search !== term.trim();
  const products = data?.physicalProducts?.products?.filter(item => !item.cjCountryCode) ?? [];
  const pages = data?.physicalProducts?.totalPages ?? 0;
  const product = products.find(item => item.id === selection);
  const unit = product ? price(product) : null;
  const available = product ? availableUnits(product) : 0;
  const amount = (unit ?? 0) * quantity;
  const payable = !searching && !error && !busy && !recovery.blocked &&
    quantity <= available && amount >= 50 && amount <= 99_999_999;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!payable || !product || !unit || pending.current || !remainingSeconds(order, Date.now())) return;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const form = new FormData(event.currentTarget);
      const input = {
        orderId: order.id, productId: product.id, quantity, locale, expectedUnitMinor: unit,
        color: form.has("color") ? String(form.get("color")) : undefined,
        size: form.has("size") ? String(form.get("size")) : undefined,
      };
      attempt.current = nextAttempt(attempt.current, JSON.stringify(input));
      const { data } = await add({ variables: { ...input, requestKey: attempt.current.key } });
      const confirmation = data?.addOrderItem;
      if (!validId(confirmation?.order)) throw new Error("Missing linked order");
      if (confirmation.paymentIntentClientSecret === null) {
        window.location.replace("/" + locale + "/page/order-success?order_id=" + confirmation.order);
        return;
      }
      const destination = checkoutDestination(confirmation.paymentIntentClientSecret);
      await recovery.persist(confirmation.order);
      if (!destination) throw new Error("Missing payment destination");
      window.location.assign(destination);
    } catch {
      setFailed(true);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  if (recovery.checking) return <p role="status">{text("confirming")}</p>;
  if (recovery.orderId) return <LocalLink className={css.button}
    href={"/page/account/cart?checkout_order=" + recovery.orderId}>{copy.review}</LocalLink>;

  return <form className={css.editor} method="post" onSubmit={submit} aria-busy={busy}>
    <p>{copy.separate}</p>
    <fieldset className={css.editor} disabled={busy}>
      <legend className="hs-visually-hidden">{copy.add}</legend>
      <label>{text("search")}
        <input type="search" maxLength={100} value={term} autoComplete="off"
          onChange={event => { setTerm(event.target.value); setSelection(""); }} />
      </label>
      {searching ? <p role="status">{text("search")}…</p> : error ?
        <button type="button" className={css.action} onClick={() => void refetch().catch(() => undefined)}>{text("retry")}</button> :
        !products.length ? <p role="status">{copy.unavailable}</p> :
          <div className={css.products}>
            {products.map(item => {
              const minor = price(item);
              const soldOut = availableUnits(item) === 0 || !minor;
              return <label key={item.id} className={css.product}>
                <input type="radio" name="product" value={item.id} checked={item.id === selection}
                  disabled={soldOut} onChange={() => { setSelection(item.id); setQuantity(1); setFailed(false); }} />
                <img width="42" height="54" src={imageSource(item.images?.[0])} alt="" />
                <span><bdi>{item.title}</bdi>
                  <strong>{soldOut ? text("soldOut") : formatMoney(minor / 100, locale)}</strong>
                </span>
              </label>;
            })}
          </div>}
      {!searching && pages > 1 && <div className={css.row}>
        {[-1, 1].map(step => <button key={step} type="button" className={css.action}
          disabled={criteria.page + step < 1 || criteria.page + step > pages}
          onClick={() => { setSelection(""); setCriteria({ ...criteria, page: criteria.page + step }); }}>
          {text(step === -1 ? "previous" : "next")}
        </button>)}
      </div>}
      {product && <div className={css.options} key={product.id}>
        <Variant name="color" label={text("chooseColor")} options={product.colors} />
        <Variant name="size" label={text("chooseSize")} options={product.sizes} />
        <label>{text("quantity")}
          <select value={quantity} onChange={event => setQuantity(Number(event.target.value))}>
            {Array.from({ length: available }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
          </select>
        </label>
      </div>}
    </fieldset>
    {failed && <p role="alert" className={css.error}>{copy.error}</p>}
    <button className={css.button} type="submit" disabled={!payable}>
      {busy ? text("checkoutBusy") : copy.pay}
      {product && <bdi>{formatMoney(amount / 100, locale)}</bdi>}
    </button>
  </form>;
}
