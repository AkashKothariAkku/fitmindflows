import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found", robots: { index: false, follow: false } };

const links = [["/programs", "Programs"], ["/locations", "Find a gym"], ["/memberships", "Memberships"], ["/classes", "Class schedule"], ["/blog", "Blog"], ["/contact", "Contact"]];
export default function NotFound() {
  return (
    <div className="surface-dark flex min-h-screen items-center justify-center px-4">
      <main id="main" className="max-w-xl text-center">
        <p className="font-display text-8xl font-bold text-brand" aria-hidden>404</p>
        <h1 className="mt-2 font-display text-3xl font-bold uppercase text-white">This rep did not count</h1>
        <p className="mt-3 text-white/60">The page you are looking for has moved or does not exist. Try one of these instead.</p>
        <ul className="mt-8 flex flex-wrap justify-center gap-3">{links.map(([h, l]) => <li key={h}><Link href={h} className="inline-block rounded-full border border-white/20 px-5 py-2 text-sm text-white hover:border-brand hover:text-brand">{l}</Link></li>)}</ul>
        <Link href="/" className="mt-8 inline-flex h-12 items-center rounded-full bg-brand px-8 font-semibold text-ink">Back to home</Link>
      </main>
    </div>
  );
}
