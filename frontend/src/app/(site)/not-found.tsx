import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass } from "@/components/ui/Button";

export const metadata: Metadata = { title: "Page not found", robots: { index: false, follow: false } };

const links: [string, string][] = [["/programs", "Programs"], ["/locations", "Find a gym"], ["/memberships", "Memberships"], ["/classes", "Class schedule"], ["/blog", "Blog"], ["/contact", "Contact"]];

/** 404 for the public site: rendered inside the site layout (header, footer, <html lang>) and noindex. */
export default function SiteNotFound() {
  return (
    <div className="container-site flex min-h-[60vh] flex-col items-center justify-center py-20 text-center">
      <p className="font-display text-8xl font-bold text-brand" aria-hidden>404</p>
      <h1 className="mt-2 font-display text-3xl font-bold uppercase text-white">This rep did not count</h1>
      <p className="mt-3 max-w-xl text-white/60">The page you are looking for has moved or does not exist. Try one of these instead.</p>
      <ul className="mt-8 flex flex-wrap justify-center gap-3">{links.map(([h, l]) => <li key={h}><Link href={h} className="inline-block rounded-full border border-white/20 px-5 py-2 text-sm text-white hover:border-brand hover:text-brand">{l}</Link></li>)}</ul>
      <Link href="/" className={`${buttonClass({ size: "lg" })} mt-8`}>Back to home</Link>
    </div>
  );
}
