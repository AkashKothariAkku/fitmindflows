"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Menu, X } from "lucide-react";
import { buttonClass } from "@/components/ui/Button";
import { COMPANY_LINKS, MAIN_LINKS } from "./nav";
import { AuthLink } from "./AuthLink";

type L = { href: string; label: string };
export function MobileMenu({ settings, programs, branches }: { settings: { name: string; phone: string }; programs: L[]; branches: L[] }) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const path = usePathname();
  useEffect(() => setMounted(true), []);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", k);
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [open]);
  const row = "block rounded-lg px-3 py-3 text-base font-medium text-white/90 hover:bg-white/5";
  const drawer = (
    <div id="mobile-menu" role="dialog" aria-modal="true" aria-label={`${settings.name} menu`} className="fixed inset-x-0 bottom-0 top-16 z-50 overflow-y-auto bg-ink-900 px-4 pb-24 pt-4 lg:hidden">
      <nav aria-label="Mobile">
        <details className="group"><summary className={`${row} cursor-pointer`}>Programs</summary>
          <div className="ml-3 border-l border-white/10 pl-3">{programs.map((p) => <Link key={p.href} href={p.href} className="block py-2 text-sm text-white/70">{p.label}</Link>)}<Link href="/programs" className="block py-2 text-sm font-semibold text-brand">All programs</Link></div>
        </details>
        <details className="group"><summary className={`${row} cursor-pointer`}>Locations</summary>
          <div className="ml-3 border-l border-white/10 pl-3">{branches.map((p) => <Link key={p.href} href={p.href} className="block py-2 text-sm text-white/70">{p.label}</Link>)}<Link href="/locations" className="block py-2 text-sm font-semibold text-brand">Find a gym</Link></div>
        </details>
        {MAIN_LINKS.map((l) => <Link key={l.href} href={l.href} className={row}>{l.label}</Link>)}
        <p className="px-3 pb-1 pt-4 text-xs uppercase tracking-widest text-white/60">Company</p>
        {COMPANY_LINKS.map((l) => <Link key={l.href} href={l.href} className={row}>{l.label}</Link>)}
      </nav>
      <div className="mt-6 grid gap-3">
        <Link href="/free-trial" className={buttonClass({ size: "lg", full: true })}>Book a free trial</Link>
        <AuthLink className={buttonClass({ variant: "outline", size: "lg", full: true })} />
      </div>
    </div>
  );
  return (
    <>
      <button type="button" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} aria-controls="mobile-menu" onClick={() => setOpen((o) => !o)}
        className="rounded-full p-2 text-white hover:bg-white/10 lg:hidden">
        {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
      </button>
      {/* Portalled to <body>: the header has `backdrop-blur-xl` (a CSS `backdrop-filter`), which makes it the *containing
          block* for any `position:fixed` descendant (a CSS spec gotcha, same as `transform`/`filter`) — without the
          portal this drawer's `fixed inset-x-0 bottom-0 top-16` resolved against the ~65px-tall header, not the
          viewport, collapsing it to a sliver instead of a full-screen menu. */}
      {mounted && open && createPortal(drawer, document.body)}
    </>
  );
}
