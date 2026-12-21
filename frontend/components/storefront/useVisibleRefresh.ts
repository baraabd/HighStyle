import { useEffect } from "react";

type Refreshable = {
  refetch: () => Promise<unknown>;
  startPolling: (intervalMs: number) => void;
  stopPolling: () => void;
};

// Read the store's synchronized snapshot only while the shopper is active.
// Returning to the page refreshes immediately, without a new supplier call.
export default function useVisibleRefresh({ refetch, startPolling, stopPolling }: Refreshable,
  active: boolean, intervalMs: number) {
  useEffect(() => {
    if (!active) return;
    const sync = () => {
      stopPolling();
      if (!document.hidden && navigator.onLine) {
        void refetch().catch(() => undefined);
        startPolling(intervalMs);
      }
    };
    if (!document.hidden && navigator.onLine) startPolling(intervalMs);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      stopPolling();
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, [active, intervalMs, refetch, startPolling, stopPolling]);
}
