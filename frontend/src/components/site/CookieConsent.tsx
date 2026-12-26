"use client";
import Script from "next/script";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";

const KEY = "fmf-consent";
/** Cookie banner + consent-gated analytics (GA4 / GTM / Meta Pixel) loaded lazily only after acceptance. */
export function CookieConsent({ gaId, gtmId, metaPixel }: { gaId?: string; gtmId?: string; metaPixel?: string }) {
  const [choice, setChoice] = useState<string | null | undefined>(undefined);
  useEffect(() => { try { setChoice(localStorage.getItem(KEY)); } catch { setChoice(null); } }, []);
  const set = (v: string) => { try { localStorage.setItem(KEY, v); } catch { /* ignore */ } setChoice(v); };
  return (
    <>
      {choice === "all" && (
        <>
          {gaId && (<>
            <Script src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`} strategy="lazyOnload" />
            <Script id="ga-init" strategy="lazyOnload">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${gaId}');`}</Script>
          </>)}
          {gtmId && <Script id="gtm" strategy="lazyOnload">{`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s);j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtmId}');`}</Script>}
          {metaPixel && <Script id="fbq" strategy="lazyOnload">{`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${metaPixel}');fbq('track','PageView');`}</Script>}
        </>
      )}
      {choice === null && (
        // `right-[4.75rem]` (not `inset-x-3`) on mobile leaves the floating WhatsApp button's column clear so the banner never covers it.
        <div role="dialog" aria-label="Cookie consent" className="fixed left-3 right-[4.75rem] bottom-20 z-[60] mx-auto max-w-2xl rounded-2xl border border-white/10 bg-ink-800/95 p-4 shadow-2xl backdrop-blur-xl sm:p-5 lg:bottom-6 lg:left-6 lg:right-auto">
          <p className="text-sm text-white/80">We use cookies to run the site and, with your consent, to understand how it is used. Read our <Link href="/privacy" className="text-brand underline">privacy policy</Link>.</p>
          <div className="mt-3 flex gap-2"><Button size="sm" onClick={() => set("all")}>Accept all</Button><Button size="sm" variant="outline" onClick={() => set("essential")}>Essential only</Button></div>
        </div>
      )}
    </>
  );
}
