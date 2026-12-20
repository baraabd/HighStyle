import {
  createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode,
} from "react";
import { useRouter } from "next/router";
import { assignment, defaults, parseDisplay, sample, type Cohort, type Display, type EventName } from "./experiment";

type Experience = {
  enabled: boolean;
  ready: boolean;
  display: Display;
  changeDisplay: (next: Display) => void;
  track: (event: EventName, value?: number) => void;
};

const StoreExperience = createContext<Experience>({
  enabled: false, ready: false, display: defaults, changeDisplay: () => {}, track: () => {},
});

export function useExperience() {
  return useContext(StoreExperience);
}

// Delay storage access until hydration, including in browsers where even the getter throws.
const settings = {
  getItem(key: string) { return window.localStorage.getItem(key); },
  setItem(key: string, value: string) { window.localStorage.setItem(key, value); },
};

function readDisplay() {
  try {
    return parseDisplay(settings.getItem("hs:theme"), settings.getItem("hs:density"));
  } catch { return defaults; }
}

export function ExperienceProvider({ children }: { children: ReactNode }) {
  const { events } = useRouter();
  const [cohort, setCohort] = useState<Cohort | null>(null);
  const [display, setDisplay] = useState(defaults);
  const [darkSystem, setDarkSystem] = useState(false);
  const enabled = cohort === "maison";

  useEffect(() => {
    setCohort(assignment(process.env.NEXT_PUBLIC_MAISON_ROLLOUT, settings, Math.random));
    setDisplay(readDisplay());
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    const sync = () => setDarkSystem(Boolean(media?.matches));
    const refresh = (event: StorageEvent) => {
      if (!event.key || event.key === "hs:theme" || event.key === "hs:density") setDisplay(readDisplay());
    };
    sync();
    media?.addEventListener?.("change", sync);
    window.addEventListener("storage", refresh);
    return () => {
      media?.removeEventListener?.("change", sync);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  const track = useCallback((event: EventName, value?: number) => {
    const detail = sample(cohort ?? "off", event, value);
    if (detail && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("highstyle:experience", { detail }));
    }
  }, [cohort]);

  useEffect(() => {
    if (!cohort || cohort === "off") return;
    track("exposure");
    let started: number | undefined;
    const start = () => { started = performance.now(); };
    const finish = () => {
      if (started !== undefined) track("navigation_ms", performance.now() - started);
      started = undefined;
    };
    const fail = (error: { cancelled?: boolean }) => {
      if (!error.cancelled) track("navigation_error");
      started = undefined;
    };
    events.on("routeChangeStart", start);
    events.on("routeChangeComplete", finish);
    events.on("routeChangeError", fail);
    let observer: PerformanceObserver | undefined;
    if (typeof PerformanceObserver !== "undefined" && PerformanceObserver.supportedEntryTypes?.includes("paint")) {
      observer = new PerformanceObserver(list => {
        for (const entry of list.getEntriesByName("first-contentful-paint")) track("paint_ms", entry.startTime);
      });
      try { observer.observe({ type: "paint", buffered: true }); }
      catch { observer.disconnect(); }
    }
    return () => {
      observer?.disconnect();
      events.off("routeChangeStart", start);
      events.off("routeChangeComplete", finish);
      events.off("routeChangeError", fail);
    };
  }, [cohort, events, track]);

  const changeDisplay = useCallback((next: Display) => {
    setDisplay(next);
    track("display_change");
    try {
      settings.setItem("hs:theme", next.theme);
      settings.setItem("hs:density", next.density);
    } catch { /* In-memory choices remain available. */ }
  }, [track]);
  const value = useMemo(() => ({
    enabled, ready: cohort !== null, display, changeDisplay, track,
  }), [enabled, cohort, display, changeDisplay, track]);
  const dark = display.theme === "dark" || (display.theme === "system" && darkSystem);
  return <StoreExperience.Provider value={value}>
    <div id="top" className="hs-site" data-maison={enabled ? "v1" : undefined}
      data-theme={enabled ? (dark ? "dark" : "light") : undefined}
      data-density={enabled ? display.density : undefined}>
      {children}
    </div>
  </StoreExperience.Provider>;
}
