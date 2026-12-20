import React, { createContext, useContext, useEffect, useState } from "react";
import type { Customer } from "../../GraphQL/Mutations/authMutations";
import { gql, type TypedDocumentNode } from "@apollo/client";
import { useApolloClient } from "@apollo/client/react";
export const CUSTOMER_CHANGED = "highstyle:customer-changed";
export const CART_CHANGED = "highstyle:cart-changed";
type Session = { customer: Customer | null; ready: boolean };
const initialSession: Session = { customer: null, ready: false };
const CustomerSession = createContext<Session>(initialSession);
const CURRENT_CUSTOMER: TypedDocumentNode<{ currentCustomer: Customer }> = gql`query CurrentCustomer { currentCustomer { id isGuest email firstname lastname } }`;
export function refreshCart() { if (typeof window !== "undefined") window.dispatchEvent(new Event(CART_CHANGED)); }

// Local display storage is not authentication. Refresh from the verified server session.
export function CustomerSessionProvider({ children }: { children: React.ReactNode }) {
  const client = useApolloClient();
  const [session, setSession] = useState<Session>(initialSession);
  useEffect(() => {
    let generation = 0;
    let active = true;
    const sync = async () => {
      const current = ++generation;
      setSession(initialSession);
      let customer: Customer | null = null;
      try { customer = (await client.query({ query: CURRENT_CUSTOMER, fetchPolicy: "network-only" })).data?.currentCustomer || null; }
      catch (_) { /* Missing, expired and unavailable sessions fail closed. */ }
      if (!active || current !== generation) return;
      try {
        const stored = localStorage.getItem("customerDetail");
        // Do not retain guest contact addresses in long-lived display storage.
        const next = customer ? JSON.stringify(customer.isGuest ? { id: customer.id, isGuest: true } : customer) : null;
        if (next !== stored) {
          if (next) localStorage.setItem("customerDetail", next);
          else localStorage.removeItem("customerDetail");
        }
      } catch (_) { /* A verified session does not depend on writable localStorage. */ }
      setSession({ customer, ready: true });
    };
    const changed = (event: Event) => { if (!(event instanceof StorageEvent) || event.key === "customerDetail" || event.key === null) void sync(); };
    void sync();
    window.addEventListener("storage", changed);
    window.addEventListener(CUSTOMER_CHANGED, changed);
    return () => { active = false; generation++; window.removeEventListener("storage", changed); window.removeEventListener(CUSTOMER_CHANGED, changed); };
  }, [client]);
  return <CustomerSession.Provider value={session}>{children}</CustomerSession.Provider>;
}
export default function useCustomer() { return useContext(CustomerSession); }
