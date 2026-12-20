import { useEffect, useState } from "react";

export default function useFormReady(routerReady: boolean) {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  return hydrated && routerReady;
}
