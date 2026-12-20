import { useEffect, useState } from "react";

type Result = { key: string; data: unknown; failed: boolean };

// Keep private checkout data out of persistent browser storage and shared caches.
export default function useCheckoutContext(customerId: string, path: string | null) {
  const [result, setResult] = useState<Result>();
  const key = customerId + "/" + path;
  useEffect(() => {
    if (!path) {
      setResult(undefined);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4500);
    let active = true;
    async function read() {
      try {
        const response = await fetch("/api/checkout-context/" + path, {
          cache: "no-store", credentials: "same-origin", signal: controller.signal,
          headers: { "X-HighStyle-Client": "storefront", "X-HighStyle-Customer": customerId },
        });
        if (!response.ok) throw new Error("Checkout context unavailable");
        const data: unknown = await response.json();
        if (active) setResult({ key, data, failed: false });
      } catch {
        if (active) setResult({ key, data: null, failed: true });
      } finally {
        window.clearTimeout(timer);
      }
    }
    void read();
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [customerId, key, path]);
  const current = path && result?.key === key ? result : null;
  return { loading: !!path && !current, failed: !!current?.failed, data: current?.data };
}
