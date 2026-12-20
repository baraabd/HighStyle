import { useCallback, useEffect, useRef, useState } from "react";
import type { BagDraft, BagSnapshot } from "../../../API/shared/cartExperience.ts";
import type { Address } from "../../GraphQL/Queries/orderQueries";
import type { Confirmation } from "../../GraphQL/Mutations/orderMutations";
import { refreshCart } from "../storefront/useCustomer";
import { useExperience } from "../storefront/Experience";
import { editLine, preview, readDraft, storeDraft } from "./bag";

class BagError extends Error {
  constructor(status: number) {
    super("Unable to refresh the shopping bag");
    this.status = status;
  }
  readonly status: number;
}

async function request(customer: string, path: string, signal?: AbortSignal, body?: object) {
  const response = await fetch("/api/storefront/cart/" + path, {
    method: body ? "POST" : "GET", headers: {
      "X-HighStyle-Client": "storefront", "X-HighStyle-Customer": customer,
      ...(body && { "Content-Type": "application/json" }),
    },
    credentials: "same-origin", cache: "no-store", signal, body: body && JSON.stringify(body),
  });
  if (!response.ok) throw new BagError(response.status);
  return response;
}

type Failure = "offline" | "conflict" | "session" | "unavailable";

export default function useBag(customer: string | undefined, blocked: boolean) {
  const { track } = useExperience();
  const [snapshot, setSnapshot] = useState<BagSnapshot | null>();
  const [draft, setDraft] = useState<BagDraft | null>(() => customer ? readDraft(customer) : null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [volatile, setVolatile] = useState(false);
  const [generation, setGeneration] = useState(0);
  const seen = useRef<string | null>(null);
  const refresh = useCallback(() => setGeneration(value => value + 1), []);

  useEffect(() => {
    if (!customer) return;
    const wake = () => refresh();
    window.addEventListener("online", wake);
    window.addEventListener("offline", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      window.removeEventListener("online", wake);
      window.removeEventListener("offline", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [customer, refresh]);

  useEffect(() => {
    if (!customer) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = (ms: number) => { timer = setTimeout(refresh, ms); };
    async function run(owner: string) {
      if (document.hidden) return;
      if (!navigator.onLine) { setFailure("offline"); return; }
      try {
        if (draft && !blocked) {
          setSyncing(true);
          await request(owner, "sync", signal, draft);
          if (signal.aborted) return;
          storeDraft(owner, draft, null);
          setSnapshot(current => preview(current, draft));
          setDraft(null);
          setVolatile(false);
          setFailure(null);
          track("cart_sync", draft.changes.length);
          // Clearing the draft triggers a fresh authoritative snapshot.
          return;
        }
        const response = await request(owner, "snapshot", signal);
        const next: BagSnapshot | null = await response.json();
        if (signal.aborted) return;
        if (seen.current !== (next?.id ?? "") + "/" + next?.revision) {
          if (seen.current !== null || draft) refreshCart();
          else track("cart_view", next?.products.length ?? 0);
          seen.current = (next?.id ?? "") + "/" + next?.revision;
          if (next?.offer) track("cart_offer", next.offer.discountMinor);
        }
        setSnapshot(next);
        setFailure(null);
        if (!next) { schedule(20_000); return; }
        const since = Date.now();
        const event = await request(owner, "events?id=" + next.id + "&revision=" + next.revision, signal);
        if (!signal.aborted) schedule(event.status === 200 ? 120 : Math.max(100, 20_000 - (Date.now() - since)));
      } catch (error) {
        if (signal.aborted) return;
        track("cart_error");
        if (error instanceof BagError && [401, 403].includes(error.status)) {
          setSnapshot(undefined);
          setFailure("session");
        } else if (draft && error instanceof BagError && [400, 409].includes(error.status)) {
          setFailure("conflict");
        } else {
          setFailure(navigator.onLine ? "unavailable" : "offline");
          schedule(15_000);
        }
      } finally {
        if (!signal.aborted) setSyncing(false);
      }
    }
    setSyncing(false);
    timer = setTimeout(() => { void run(customer); }, draft ? 180 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [blocked, customer, draft, generation, refresh, track]);

  function change(lineId: string, quantity: number) {
    if (!customer || !snapshot || syncing || blocked || failure === "conflict") return;
    const next = editLine(snapshot, draft, lineId, quantity);
    setVolatile(!storeDraft(customer, draft, next) && !!next);
    setDraft(next);
  }

  function discard() {
    if (!customer || syncing) return;
    storeDraft(customer, draft, null);
    setDraft(null);
    setSnapshot(undefined);
    setFailure(null);
    setVolatile(false);
    refresh();
  }

  async function checkout(shippingAddress: Address, locale: string): Promise<Confirmation> {
    if (!customer || !snapshot?.quoteKey || draft || failure || blocked) throw new Error("Missing current cart quote");
    try {
      const result = await request(customer, "checkout", undefined, {
        cartId: snapshot.id, quoteKey: snapshot.quoteKey, shippingAddress, locale,
      });
      return await result.json();
    } catch (error) {
      refresh();
      throw error;
    }
  }

  return {
    cart: preview(snapshot, draft), pending: !!draft, failure, volatile, syncing, change, refresh, checkout, discard,
    loading: snapshot === undefined && !failure, error: snapshot === undefined && !!failure,
    locked: syncing || failure === "conflict", canPay: !!snapshot?.quoteKey && !draft && !failure,
  };
}
