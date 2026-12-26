"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard, ScanLine, UsersRound, CalendarCheck, CreditCard, Target, Ticket, Megaphone, BadgeIndianRupee, CalendarDays, LayoutTemplate, Clock, Dumbbell, Apple,
  MapPin, Sparkles, Flame, UserCheck, PanelsTopLeft, PenLine, Tags, Quote, CircleHelp, Images, FolderOpen, Briefcase, Milestone, ChartColumn, Bell, Users, ShieldCheck,
  Settings, ScrollText, Menu, Moon, Sun, Search, LogOut, ChevronRight, ShieldAlert, X, Home, Gift,
} from "lucide-react";
import { useAuth } from "@/lib/admin/auth";
import { ALL_NAV, NAV } from "@/lib/admin/nav";
import { Button, EmptyState, useOverlay } from "./ui";
import { cn } from "@/lib/admin/util";
import { useTheme } from "./Providers";

const ICONS: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  LayoutDashboard, ScanLine, UsersRound, CalendarCheck, CreditCard, Target, Ticket, Megaphone, BadgeIndianRupee, CalendarDays, LayoutTemplate, Clock, Dumbbell, Apple,
  MapPin, Sparkles, Flame, UserCheck, PanelsTopLeft, PenLine, Tags, Quote, CircleHelp, Images, FolderOpen, Briefcase, Milestone, ChartColumn, Bell, Users, ShieldCheck, Settings, ScrollText, Gift,
};
const NavIcon = ({ name, size = 17 }: { name: string; size?: number }) => { const I = ICONS[name] ?? LayoutDashboard; return <I size={size} />; };

export function Forbidden({ required }: { required?: string | string[] }) {
  const { role } = useAuth();
  return (
    <div className="mx-auto max-w-md py-20">
      <EmptyState titleAs="h1" icon={<ShieldAlert size={44} className="text-amber-500" />} title="403 - You don't have access to this"
        hint={`Your role (${role || "unknown"}) is missing the permission${required ? ` "${Array.isArray(required) ? required.join(" or ") : required}"` : ""}. Ask a super admin to update your role if you need it.`}
        action={<Link href="/admin" className="a-btn"><Home size={14} />Back to start</Link>} />
    </div>
  );
}

function CommandPalette({ open, onClose, items }: { open: boolean; onClose: () => void; items: { href: string; label: string; icon: string; keywords?: string }[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useOverlay(open, onClose, box);
  useEffect(() => { if (open) { setQ(""); setIdx(0); setTimeout(() => ref.current?.focus(), 10); } }, [open]);
  const res = useMemo(() => { const s = q.toLowerCase(); return items.filter((i) => !s || `${i.label} ${i.keywords ?? ""}`.toLowerCase().includes(s)).slice(0, 12); }, [q, items]);
  if (!open) return null;
  const go = (h: string) => { router.push(h); onClose(); };
  return (
    <>
      <div className="a-overlay" onClick={onClose} aria-hidden="true" />
      <div ref={box} className="a-modal a-modal-top" role="dialog" aria-modal="true" aria-label="Jump to a screen" tabIndex={-1}>
        <div className="a-bb a-sheet-head flex items-center gap-2 px-3"><Search size={16} className="a-muted" />
          <input ref={ref} aria-label="Search screens" value={q} onChange={(e) => { setQ(e.target.value); setIdx(0); }} placeholder="Jump to a screen..." className="h-12 flex-1 bg-transparent outline-none"
            onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => Math.min(i + 1, res.length - 1)); } else if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); } else if (e.key === "Enter" && res[idx]) go(res[idx].href); else if (e.key === "Escape") onClose(); }} />
          <kbd className="a-line hidden rounded px-1.5 text-[11px] a-muted sm:block">Esc</kbd><button type="button" aria-label="Close search" className="a-btn a-btn-ghost a-btn-sm sm:!hidden" onClick={onClose}><X size={16} /></button></div>
        <ul aria-label="Matching screens" className="max-h-[min(20rem,55dvh)] overflow-auto overscroll-contain p-1.5">
          {res.map((r, i) => <li key={r.href}><button aria-current={i === idx ? "true" : undefined} className={cn("flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left", i === idx && "bg-[var(--hover)]")} onMouseEnter={() => setIdx(i)} onClick={() => go(r.href)}><NavIcon name={r.icon} size={16} />{r.label}</button></li>)}
          {!res.length && <li className="a-muted p-4 text-center">No matching screens</li>}
        </ul>
      </div>
    </>
  );
}

function crumbs(path: string) {
  const parts = path.replace(/^\/admin\/?/, "").split("/").filter(Boolean);
  const out: { label: string; href: string }[] = [{ label: "Admin", href: "/admin" }];
  let acc = "/admin";
  parts.forEach((p, i) => {
    acc += "/" + p;
    const nav = ALL_NAV.find((n) => n.href === acc);
    const label = nav?.label ?? (i > 0 && /^[0-9a-f-]{8,}$/i.test(p) ? "Edit" : p === "new" ? "New" : p.replace(/-/g, " ").replace(/^\w/, (c) => c.toUpperCase()));
    out.push({ label, href: acc });
  });
  return out;
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const { user, role, can, logout } = useAuth();
  const path = usePathname();
  const router = useRouter();
  const { theme, toggle } = useTheme();
  const [mobile, setMobile] = useState(false);
  const [pal, setPal] = useState(false);
  const mobRef = useRef<HTMLDivElement>(null);
  useOverlay(mobile, () => setMobile(false), mobRef);
  useEffect(() => setMobile(false), [path]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPal((p) => !p); } };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
  const groups = useMemo(() => NAV.map((g) => ({ ...g, items: g.items.filter((i) => can(i.perm) && (!i.onlyRoles || i.onlyRoles.includes(role))) })).filter((g) => g.items.length), [can, role]);
  const flat = groups.flatMap((g) => g.items);
  const active = (href: string) => (href === "/admin" ? path === "/admin" : path === href || path.startsWith(href + "/"));
  const bc = crumbs(path);

  const Sidebar = (
    <nav aria-label="Main navigation" className="a-side-nav flex h-full flex-col">
      <div className="a-bb flex h-14 shrink-0 items-center gap-2 px-4">
        <Link href="/admin" className="flex items-center gap-2">
          <Image src={theme === "dark" ? "/images/FMFwhitelogo.svg" : "/images/FMFBlacklogo.svg"} alt="FitMindFlows" width={120} height={28} priority className="h-7 w-auto" />
        </Link>
        <span className="a-accent-bg rounded px-1.5 py-0.5 text-[10px] font-bold uppercase">Admin</span>
      </div>
      <div className="a-scroll flex-1 space-y-4 overflow-y-auto px-2.5 py-3">
        {groups.map((g) => (
          <div key={g.label}>
            <p className="a-muted mb-1 px-2.5 text-[10.5px] font-bold uppercase tracking-wider">{g.label}</p>
            {g.items.map((i) => <Link key={i.href} href={i.href} className={cn("a-nav", active(i.href) && "active")} aria-current={active(i.href) ? "page" : undefined}><NavIcon name={i.icon} />{i.label}</Link>)}
          </div>))}
      </div>
      <div className="a-bt flex items-center gap-2.5 p-3">
        <div className="a-accent-bg flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-bold">{(user?.full_name ?? user?.email ?? "?").slice(0, 1).toUpperCase()}</div>
        <div className="min-w-0 flex-1"><p className="truncate font-semibold">{user?.full_name ?? "Staff"}</p><p className="a-muted truncate text-[11.5px]">{role.replace(/_/g, " ")}</p></div>
        <button aria-label="Sign out" title="Sign out" className="a-btn a-btn-ghost a-btn-sm !px-1.5" onClick={async () => { await logout(); router.replace("/admin/login"); }}><LogOut size={15} /></button>
      </div>
    </nav>
  );

  return (
    <div>
      <a href="#admin-main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[100] focus:rounded focus:bg-[var(--accent)] focus:px-3 focus:py-1.5 focus:text-black">Skip to content</a>
      <aside className="a-panel a-br fixed inset-y-0 left-0 z-30 hidden w-60 lg:block">{Sidebar}</aside>
      {mobile && <><div className="a-overlay lg:hidden" onClick={() => setMobile(false)} aria-hidden="true" /><div ref={mobRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Navigation menu" className="a-panel a-br fixed inset-y-0 left-0 z-[61] w-[min(18rem,86vw)] overflow-hidden lg:hidden">{Sidebar}</div></>}
      <div className="lg:pl-60">
        <header className="a-header a-panel a-bb sticky top-0 z-20 flex items-center gap-2 sm:gap-3">
          <button className="a-btn a-btn-ghost !px-1.5 lg:!hidden" aria-label="Open menu" aria-expanded={mobile} onClick={() => setMobile(true)}>{mobile ? <X size={18} /> : <Menu size={18} />}</button>
          <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1 text-[12.5px] sm:flex">
            {bc.map((c, i) => <span key={c.href} className="flex items-center gap-1">{i > 0 && <ChevronRight size={12} className="a-muted" />}{i === bc.length - 1 ? <span className="font-semibold">{c.label}</span> : <Link href={c.href} className="a-muted hover:underline">{c.label}</Link>}</span>)}
          </nav>
          <span className="min-w-0 flex-1 truncate font-display text-[15px] font-bold sm:hidden" aria-hidden="true">{bc[bc.length - 1].label}</span>
          <div className="hidden flex-1 sm:block" />
          <button onClick={() => setPal(true)} aria-haspopup="dialog" aria-keyshortcuts="Control+K" className="a-btn max-sm:!hidden !gap-3"><Search size={14} /><span className="a-muted">Search screens</span><kbd className="a-line rounded px-1.5 text-[10.5px] a-muted">Ctrl K</kbd></button>
          <Button variant="ghost" className="sm:!hidden" aria-label="Search" onClick={() => setPal(true)}><Search size={16} /></Button>
          <Button variant="ghost" aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"} onClick={toggle}>{theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}</Button>
        </header>
        <main id="admin-main" className="a-main mx-auto max-w-[1500px]">{children}</main>
      </div>
      <CommandPalette open={pal} onClose={() => setPal(false)} items={flat} />
    </div>
  );
}
