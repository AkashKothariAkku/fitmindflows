import { Logo } from "./Logo";
import Link from "next/link";
import { ChevronDown, MapPin, Phone } from "lucide-react";
import { buttonClass } from "@/components/ui/Button";
import { telLink } from "@/lib/format";
import type { SiteMenuItem, SiteSettings } from "@/lib/site";
import type { Branch, Program } from "@/lib/types";
import { AuthLink } from "./AuthLink";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { MobileMenu } from "./MobileMenu";
import { COMPANY_LINKS, MAIN_LINKS } from "./nav";

/* px-2 (not px-3) + the tighter nav/cluster gaps below claw back ~55px so the full desktop nav still fits without
   horizontal overflow right at the `lg` breakpoint (1024px), the narrowest width it is shown at. */
const trigger = "flex items-center gap-1 rounded-full px-2 py-2 text-sm font-medium text-white/80 transition hover:text-brand focus-visible:text-brand";

export function Header({ settings, programs, branches, menus = [] }: { settings: SiteSettings; programs: Program[]; branches: Branch[]; menus?: SiteMenuItem[] }) {
  const headerLinks = menus.filter((m) => m.location === "header" && m.is_visible);
  const moreLinks = menus.filter((m) => m.location === "header_more" && m.is_visible);
  const mainNav = headerLinks.length ? headerLinks : MAIN_LINKS;
  const moreNav = moreLinks.length ? moreLinks : COMPANY_LINKS;
  const ctaLabel = settings.headerCtaLabel || "Free trial";
  const ctaHref = settings.headerCtaHref || "/free-trial";
  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-ink-900/80 backdrop-blur-xl">
      <div className="container-site flex h-16 items-center justify-between gap-4 lg:h-[72px]">
        <Link href="/" aria-label={`${settings.name} home`} className="flex shrink-0 items-center gap-2">
          <Logo light={settings.logoLight} dark={settings.logo} />
          <span className="font-display text-lg font-bold uppercase tracking-tight text-white">{settings.name}</span>
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
          <div className="group relative">
            <Link href="/programs" className={trigger}>Programs <ChevronDown className="h-4 w-4 transition group-hover:rotate-180 group-focus-within:rotate-180" aria-hidden /></Link>
            <div className="invisible absolute left-0 top-full w-[min(42rem,calc(100vw-2rem))] pt-3 opacity-0 transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
              <div className="grid grid-cols-2 gap-1 rounded-2xl border border-white/10 bg-ink-800 p-4 shadow-2xl">
                {programs.slice(0, 10).map((p) => (
                  <Link key={p.id} href={`/programs/${p.slug}`} className="rounded-xl p-3 transition hover:bg-white/5">
                    <span className="block text-sm font-semibold text-white">{p.title}</span>
                    {p.tagline && <span className="line-clamp-1 text-xs text-white/60">{p.tagline}</span>}
                  </Link>
                ))}
                <Link href="/programs" className="col-span-2 mt-1 rounded-xl bg-brand/10 p-3 text-center text-sm font-semibold text-brand hover:bg-brand/20">View all programs</Link>
              </div>
            </div>
          </div>
          <div className="group relative">
            <Link href="/locations" className={trigger}>Locations <ChevronDown className="h-4 w-4 transition group-hover:rotate-180 group-focus-within:rotate-180" aria-hidden /></Link>
            <div className="invisible absolute left-0 top-full w-[min(24rem,calc(100vw-2rem))] pt-3 opacity-0 transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
              <div className="rounded-2xl border border-white/10 bg-ink-800 p-3 shadow-2xl">
                {branches.map((b) => (
                  <Link key={b.id} href={`/locations/${b.slug}`} className="flex items-start gap-3 rounded-xl p-3 transition hover:bg-white/5">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
                    <span><span className="block text-sm font-semibold text-white">{b.name}</span><span className="line-clamp-1 text-xs text-white/60">{b.address}</span></span>
                  </Link>
                ))}
                <Link href="/locations" className="mt-1 block rounded-xl bg-brand/10 p-3 text-center text-sm font-semibold text-brand hover:bg-brand/20">Find a gym near you</Link>
              </div>
            </div>
          </div>
          {mainNav.map((l) => <Link key={l.href + l.label} href={l.href} className={trigger}>{l.label}</Link>)}
          <div className="group relative">
            <button type="button" className={trigger} aria-haspopup="true">More <ChevronDown className="h-4 w-4" aria-hidden /></button>
            <div className="invisible absolute right-0 top-full w-56 pt-3 opacity-0 transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
              <div className="rounded-2xl border border-white/10 bg-ink-800 p-2 shadow-2xl">
                {moreNav.map((l) => <Link key={l.href + l.label} href={l.href} className="block rounded-lg px-3 py-2 text-sm text-white/80 hover:bg-white/5 hover:text-brand">{l.label}</Link>)}
              </div>
            </div>
          </div>
        </nav>

        <div className="flex items-center gap-1.5">
          <a href={telLink(settings.phone)} className="hidden items-center gap-2 rounded-full px-2 py-2 text-sm font-medium text-white/80 hover:text-brand xl:flex" aria-label={`Call ${settings.phone}`}><Phone className="h-4 w-4" aria-hidden />{settings.phone}</a>
          <ThemeToggle />
          <AuthLink className="hidden items-center rounded-full px-2 py-2 text-sm font-medium text-white/80 hover:text-brand sm:inline-flex" />
          <Link href={ctaHref} className={buttonClass({ size: "sm", className: "hidden sm:inline-flex" })}>{ctaLabel}</Link>
          <MobileMenu
            settings={{ name: settings.name, phone: settings.phone }}
            programs={programs.slice(0, 12).map((p) => ({ href: `/programs/${p.slug}`, label: p.title }))}
            branches={branches.map((b) => ({ href: `/locations/${b.slug}`, label: b.name }))}
          />
        </div>
      </div>
    </header>
  );
}
