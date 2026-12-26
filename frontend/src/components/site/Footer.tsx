import { Logo } from "./Logo";
import Link from "next/link";
import { Mail, MapPin, Phone } from "lucide-react";
import { telLink } from "@/lib/format";
import { type SiteMenuItem, type SiteSettings } from "@/lib/site";
import type { Branch, Program } from "@/lib/types";
import { NewsletterForm } from "./NewsletterForm";
import { COMPANY_LINKS, LEGAL_LINKS, MAIN_LINKS, TOOL_LINKS } from "./nav";

const h = "mb-4 font-display text-sm font-bold uppercase tracking-widest text-white";
const a = "block py-1 text-sm text-white/60 transition hover:text-brand";

export function Footer({ settings, programs, branches, menus = [] }: { settings: SiteSettings; programs: Program[]; branches: Branch[]; menus?: SiteMenuItem[] }) {
  const fComp = menus.filter((m) => m.location === "footer_company" && m.is_visible);
  const fRes = menus.filter((m) => m.location === "footer_resources" && m.is_visible);
  const companyLinks = fComp.length ? fComp : [...MAIN_LINKS, ...COMPANY_LINKS];
  const resourceLinks = fRes.length ? fRes : [...TOOL_LINKS, { href: "/free-trial", label: "Free trial pass" }, ...LEGAL_LINKS];
  return (
    <footer className="border-t border-white/10 bg-ink-800">
      <div className="container-site py-14">
        <div className="mb-12 flex flex-col justify-between gap-6 border-b border-white/10 pb-10 md:flex-row md:items-center">
          <div>
            <p className="font-display text-2xl font-bold uppercase text-white">Get fit tips &amp; member-only offers</p>
            <p className="mt-1 text-sm text-white/60">One useful email a week. Unsubscribe anytime.</p>
          </div>
          <NewsletterForm />
        </div>
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <Link href="/" className="inline-flex items-center gap-2" aria-label={`${settings.name} home`}>
              <Logo />
              <span className="font-display text-xl font-bold uppercase text-white">{settings.name}</span>
            </Link>
            <p className="mt-4 max-w-xs text-sm text-white/60">{settings.tagline}</p>
            <address className="mt-5 space-y-2 text-sm not-italic text-white/70">
              <p className="flex gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />{settings.address}</p>
              <p><a className="flex gap-2 py-1 hover:text-brand" href={telLink(settings.phone)}><Phone className="h-4 w-4 text-brand" aria-hidden />{settings.phone}</a></p>
              <p><a className="flex gap-2 py-1 hover:text-brand" href={`mailto:${settings.email}`}><Mail className="h-4 w-4 text-brand" aria-hidden />{settings.email}</a></p>
            </address>
            {Object.keys(settings.socials).length > 0 && (
              <ul className="mt-5 flex flex-wrap gap-2">
                {Object.entries(settings.socials).map(([k, v]) => (
                  <li key={k}><a href={v} target="_blank" rel="noopener noreferrer me" className="rounded-full border border-white/15 px-3 py-1 text-xs capitalize text-white/70 hover:border-brand hover:text-brand">{k}</a></li>
                ))}
              </ul>
            )}
          </div>
          <nav aria-label="Programs"><p className={h}>Programs</p>{programs.slice(0, 8).map((p) => <Link key={p.id} className={a} href={`/programs/${p.slug}`}>{p.title}</Link>)}</nav>
          <nav aria-label="Locations"><p className={h}>Location</p>
            {branches.map((b) => <Link key={b.id} className={a} href={`/locations/${b.slug}`}>{b.slug === "jaisinghpura-khor" ? "Jaisinghpura Khor, Jaipur" : b.name}</Link>)}
          </nav>
          <nav aria-label="Company"><p className={h}>Company</p>{companyLinks.map((l) => <Link key={l.href + l.label} className={a} href={l.href}>{l.label}</Link>)}</nav>
          <nav aria-label="Resources"><p className={h}>Resources</p>{resourceLinks.map((l) => <Link key={l.href + l.label} className={a} href={l.href}>{l.label}</Link>)}</nav>
        </div>
        <div className="mt-12 flex flex-col justify-between gap-2 border-t border-white/10 pt-6 text-xs text-white/60 sm:flex-row">
          <p>&copy; {new Date().getFullYear()} {settings.name}. All rights reserved.{settings.gst ? ` GSTIN ${settings.gst}.` : ""}</p>
          <p>{settings.city}, Rajasthan, India</p>
        </div>
      </div>
    </footer>
  );
}
