"use client";
import dynamic from "next/dynamic";

/** The banner only renders after mount anyway, so its code (plus next/script) is fetched after hydration instead of competing with first paint. */
const CookieConsent = dynamic(() => import("./CookieConsent").then((m) => m.CookieConsent), { ssr: false });
export function CookieConsentLazy(props: { gaId?: string; gtmId?: string; metaPixel?: string }) {
  return <CookieConsent {...props} />;
}
