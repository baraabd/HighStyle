import { useEffect, useRef } from "react";
import { useRouter } from "next/router";
import CartView from "./CartView";
import css from "./cart.module.css";

export default function MiniCart({ customerId, close }: { customerId: string; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { events } = useRouter();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    events.on("routeChangeStart", close);
    events.on("hashChangeStart", close);
    return () => {
      events.off("routeChangeStart", close);
      events.off("hashChangeStart", close);
      dialog.close();
    };
  }, [events, close]);

  return <dialog ref={ref} className={css.drawer} aria-labelledby="mini-cart-title"
    onCancel={close} onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <CartView customerId={customerId} close={close} />
  </dialog>;
}
