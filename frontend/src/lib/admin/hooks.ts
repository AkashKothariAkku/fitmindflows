"use client";
import { useEffect, useState, useSyncExternalStore } from "react";

/** Subscribes to a CSS media query. `server` is the value used before hydration (admin screens render client-side only). */
export function useMedia(query: string, server = false): boolean {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(query); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
    () => window.matchMedia(query).matches,
    () => server,
  );
}

/**
 * Mirrors the *visual* viewport (the part of the screen not covered by the on-screen keyboard) into --a-vvh / --a-vvt on <html>.
 * Fixed sheets use them for height so footers stay above the keyboard on iOS Safari, where `dvh` does not react to the keyboard.
 */
export function useVisualViewportVars() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport;
    const root = document.documentElement;
    if (!vv) { setReady(true); return; }
    const sync = () => { root.style.setProperty("--a-vvh", `${Math.round(vv.height)}px`); root.style.setProperty("--a-vvt", `${Math.round(vv.offsetTop)}px`); };
    sync(); setReady(true);
    vv.addEventListener("resize", sync); vv.addEventListener("scroll", sync);
    return () => { vv.removeEventListener("resize", sync); vv.removeEventListener("scroll", sync); root.style.removeProperty("--a-vvh"); root.style.removeProperty("--a-vvt"); };
  }, []);
  return ready;
}
