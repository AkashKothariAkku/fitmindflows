import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { buttonClass } from "@/components/ui/Button";
import { SiteShell } from "@/components/site/SiteShell";
import { ToastProvider } from "@/components/ui/Toast";
import "./globals.css";

/**
 * Unmatched URLs and notFound() render this complete document (own <html lang>), so the raw 404 HTML has lang, noindex, header and footer instead
 * of Next's bare error shell (see middleware.ts note 3). `experimental.globalNotFound` has no per-route-group opt-out in Next 15.5 — it also catches
 * unmatched `/admin/*` URLs, which must NOT get the public site's chrome (cookie banner, WhatsApp button, "free trial" CTA). middleware.ts (note 4)
 * stamps `x-fmf-area: admin` on `/admin/*` requests; this file reads it and renders a minimal, neutral admin 404 for that case instead of the public
 * one. It never imports from src/app/admin or src/components/admin — the admin area keeps owning its own look everywhere except this one shared shell.
 */
export const metadata: Metadata = { title: "Page not found", robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#0b0b0c", width: "device-width", initialScale: 1 };

const THEME_INIT = `(function(){try{var d=document.documentElement;var m=document.cookie.match(/(?:^|; )fmf_theme=(light|dark)/);var t=m?m[1]:localStorage.getItem('fmf_theme');d.setAttribute('data-site-theme',t==='light'?'light':'dark')}catch(e){document.documentElement.setAttribute('data-site-theme','dark')}})()`;
const links: [string, string][] = [["/programs", "Programs"], ["/locations", "Find a gym"], ["/memberships", "Memberships"], ["/classes", "Class schedule"], ["/blog", "Blog"], ["/contact", "Contact"]];

function AdminNotFound() {
  return (
    <html lang="en-IN">
      <head />
      <body className="flex min-h-screen items-center justify-center bg-[#0b0d10] font-sans text-white">
        <div className="mx-4 max-w-sm rounded-xl border border-white/10 bg-white/[0.03] p-8 text-center">
          <p className="text-sm font-semibold uppercase tracking-widest text-white/40">404</p>
          <h1 className="mt-2 text-xl font-bold text-white">Page not found</h1>
          <p className="mt-2 text-sm text-white/60">This admin URL does not exist or has moved.</p>
          <Link href="/admin" className="mt-6 inline-flex h-10 items-center justify-center rounded-lg bg-white px-5 text-sm font-semibold text-[#0b0d10] hover:bg-white/90">Back to admin</Link>
        </div>
      </body>
    </html>
  );
}

export default async function GlobalNotFound() {
  const h = await headers();
  if (h.get("x-fmf-area") === "admin") return <AdminNotFound />;
  return (
    <html lang="en-IN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
      </head>
      <body className="font-sans">
        <ToastProvider>
          <SiteShell jsonLd={false}>
            <div className="container-site flex min-h-[60vh] flex-col items-center justify-center py-20 text-center">
              <p className="font-display text-8xl font-bold text-brand" aria-hidden>404</p>
              <h1 className="mt-2 font-display text-3xl font-bold uppercase text-white">This rep did not count</h1>
              <p className="mt-3 max-w-xl text-white/60">The page you are looking for has moved or does not exist. Try one of these instead.</p>
              <ul className="mt-8 flex flex-wrap justify-center gap-3">{links.map(([h2, l]) => <li key={h2}><Link href={h2} className="inline-block rounded-full border border-white/20 px-5 py-2 text-sm text-white hover:border-brand hover:text-brand">{l}</Link></li>)}</ul>
              <Link href="/" className={`${buttonClass({ size: "lg" })} mt-8`}>Back to home</Link>
            </div>
          </SiteShell>
        </ToastProvider>
      </body>
    </html>
  );
}
