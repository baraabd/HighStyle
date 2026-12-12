import React, { createContext, useContext, useEffect, useState } from "react";
import { gql, useApolloClient } from "@apollo/client";
export const CUSTOMER_CHANGED = "highstyle:customer-changed";
export const CART_CHANGED = "highstyle:cart-changed";
const CustomerSession = createContext({ customer: null, ready: false });
const CURRENT_CUSTOMER = gql`query CurrentCustomer { currentCustomer { id email firstname lastname } }`;
export function refreshCart() { if (typeof window !== "undefined") window.dispatchEvent(new Event(CART_CHANGED)); }

// Local display storage is not authentication. Refresh from the verified server session.
export function CustomerSessionProvider({ children }) {
  const client = useApolloClient();
  const [session, setSession] = useState({ customer: null, ready: false });
  useEffect(() => {
    let generation = 0;
    let active = true;
    const sync = async () => {
      const current = ++generation;
      setSession({ customer: null, ready: false });
      let customer = null;
      try { customer = (await client.query({ query: CURRENT_CUSTOMER, fetchPolicy: "network-only" })).data?.currentCustomer || null; }
      catch (_) { /* Missing, expired and unavailable sessions fail closed. */ }
      if (!active || current !== generation) return;
      try {
        const stored = localStorage.getItem("customerDetail");
        const next = customer ? JSON.stringify(customer) : null;
        if (next !== stored) {
          if (next) localStorage.setItem("customerDetail", next);
          else localStorage.removeItem("customerDetail");
        }
      } catch (_) { /* A verified session does not depend on writable localStorage. */ }
      setSession({ customer, ready: true });
    };
    const changed = event => { if (event.type !== "storage" || event.key === "customerDetail" || event.key === null) void sync(); };
    void sync();
    window.addEventListener("storage", changed);
    window.addEventListener(CUSTOMER_CHANGED, changed);
    return () => { active = false; generation++; window.removeEventListener("storage", changed); window.removeEventListener(CUSTOMER_CHANGED, changed); };
  }, [client]);
  return <CustomerSession.Provider value={session}>{children}</CustomerSession.Provider>;
}
export default function useCustomer() { return useContext(CustomerSession); }
