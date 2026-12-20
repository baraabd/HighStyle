import { useCallback, useEffect, useState } from "react";
import { useQuery } from "@apollo/client/react";
import { useRouter } from "next/router";
import { GET_MY_ORDERS } from "../../GraphQL/Queries/orderQueries";
import { clearCheckoutRecovery, hasReservedCheckout, persistCheckout, readCheckoutRecovery, validId } from "./checkoutRecovery";

type Reference = { customerId: string; orderId: string | null };

// Both checkout flows must wait for an authenticated reservation check. A
// location or storage reference alone never authorizes payment or cancellation.
export default function useRecovery(customerId?: string) {
  const router = useRouter();
  const [stored, setStored] = useState<Reference>();
  const candidate = router.query.checkout_order;
  const fromUrl = validId(candidate) ? candidate : null;
  const savedId = stored && stored.customerId === customerId ? stored.orderId : null;
  const orderId = customerId ? fromUrl ?? savedId : null;
  const { data, loading, error, refetch } = useQuery(GET_MY_ORDERS, {
    variables: { customerId: customerId ?? "", orderId },
    skip: !customerId || !orderId,
    fetchPolicy: "no-cache",
    notifyOnNetworkStatusChange: true,
  });
  const active = hasReservedCheckout(data?.GetMyOrder?.find(order => order.id === orderId));
  const failed = !!error || data?.GetMyOrder === null;
  const checking = !!customerId && (!router.isReady || stored?.customerId !== customerId ||
    (!!orderId && !failed && (loading || !data)));

  useEffect(() => {
    if (!customerId) { setStored(undefined); return; }
    try { setStored({ customerId, orderId: readCheckoutRecovery(sessionStorage, customerId) }); }
    catch { setStored({ customerId, orderId: null }); }
  }, [customerId]);

  useEffect(() => {
    function restore(event: PageTransitionEvent) {
      if (!event.persisted || !customerId) return;
      try {
        const previous = readCheckoutRecovery(sessionStorage, customerId);
        if (previous) setStored({ customerId, orderId: previous });
      } catch { /* History still identifies the reservation when storage is disabled. */ }
      if (orderId) void refetch().catch(() => undefined);
    }
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, [customerId, orderId, refetch]);

  const clear = useCallback(async () => {
    if (!customerId || !orderId) return;
    try { clearCheckoutRecovery(sessionStorage, customerId, orderId); } catch { /* Storage is optional. */ }
    if (savedId === orderId) setStored({ customerId, orderId: null });
    if (fromUrl) {
      const { checkout_order: _removed, ...query } = router.query;
      await router.replace({ pathname: router.pathname, query }, undefined, { shallow: true, scroll: false });
    }
  }, [customerId, orderId, savedId, fromUrl, router]);

  useEffect(() => {
    if (orderId && !checking && !active && !failed) void clear().catch(() => undefined);
  }, [orderId, checking, active, failed, clear]);

  async function persist(id: string) {
    if (!customerId || !validId(id)) throw new Error("Invalid checkout reference");
    setStored({ customerId, orderId: id });
    await persistCheckout(router, customerId, id);
  }

  return { orderId, active, checking, failed, blocked: checking || !!orderId, clear, persist, refetch };
}
