"use client";
import { Logo } from "@/components/site/Logo";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CalendarDays, CreditCard, Dumbbell, Flame, Gift, LayoutDashboard, LineChart, LogOut, QrCode, Ticket, User as UserIcon } from "lucide-react";
import { Spinner } from "@/components/ui/Card";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { cn } from "@/components/ui/cn";
import { fetchMe, hasSession, logout, isApiError } from "@/lib/auth";
import type { User } from "@/lib/types";

const NAV = [
  { href: "/account", label: "Dashboard", icon: LayoutDashboard }, { href: "/account/membership", label: "Membership", icon: Ticket },
  { href: "/account/classes", label: "Classes", icon: CalendarDays }, { href: "/account/attendance", label: "Attendance", icon: QrCode },
  { href: "/account/progress", label: "Progress", icon: LineChart }, { href: "/account/coaching", label: "Coaching & PRs", icon: Flame }, { href: "/account/plans", label: "Workout & diet", icon: Dumbbell },
  { href: "/account/payments", label: "Payments", icon: CreditCard }, { href: "/account/notifications", label: "Notifications", icon: Bell },
  { href: "/account/referrals", label: "Referrals", icon: Gift }, { href: "/account/profile", label: "Profile", icon: UserIcon },
];

export function useMe() {
  return useQuery<User>({ queryKey: ["me"], queryFn: fetchMe, staleTime: 60_000, retry: (n, e) => !(isApiError(e) && e.status === 401) && n < 1 });
}

function Guard({ children }: { children: ReactNode }) {
  const router = useRouter(); const path = usePathname(); const qc = useQueryClient();
  const [ready, setReady] = useState(false);
  const me = useMe();
  useEffect(() => {
    if (!hasSession()) router.replace(`/login?next=${encodeURIComponent(path)}`); else setReady(true);
  }, [router, path]);
  useEffect(() => { if (me.error && isApiError(me.error) && me.error.status === 401) router.replace(`/login?next=${encodeURIComponent(path)}`); }, [me.error, router, path]);
  if (!ready || me.isLoading) return <div className="flex min-h-screen items-center justify-center"><Spinner className="h-8 w-8" /></div>;
  const u = me.data;
  const doLogout = async () => { await logout(); qc.clear(); router.replace("/login"); };
  return (
    <div className="min-h-screen pb-20 lg:pb-0">
      <a href="#main" className="skip-link">Skip to main content</a>
      <header className="sticky top-0 z-40 border-b border-white/10 bg-ink-900/90 backdrop-blur-xl">
        <div className="container-site flex h-16 items-center justify-between">
          <Link href="/" className="flex items-center gap-2" aria-label="FitMindFlows website"><Logo className="h-9 w-auto" /><span className="font-display font-bold uppercase text-white">Member area</span></Link>
          <div className="flex items-center gap-3 text-sm">
            <ThemeToggle />
            <span className="hidden text-white/70 sm:inline">{u?.full_name}</span>
            {u?.permissions?.length ? <Link href="/admin" className="text-brand hover:underline">Admin</Link> : null}
            <button onClick={doLogout} className="flex items-center gap-1 rounded-full border border-white/15 px-3 py-1.5 text-white/80 hover:border-brand hover:text-brand"><LogOut className="h-4 w-4" aria-hidden />Sign out</button>
          </div>
        </div>
      </header>
      <div className="container-site grid gap-8 py-8 lg:grid-cols-[15rem_1fr]">
        <nav aria-label="Account" className="hidden lg:block"><ul className="sticky top-24 space-y-1">{NAV.map((n) => <li key={n.href}><NavLink {...n} path={path} /></li>)}</ul></nav>
        <main id="main" className="min-w-0">{children}</main>
      </div>
      <nav aria-label="Account quick" className="pb-safe fixed inset-x-0 bottom-0 z-40 flex overflow-x-auto border-t border-white/10 bg-ink-900/95 backdrop-blur-xl lg:hidden no-scrollbar">
        {NAV.map((n) => <NavLink key={n.href} {...n} path={path} mobile />)}
      </nav>
    </div>
  );
}
function NavLink({ href, label, icon: I, path, mobile }: { href: string; label: string; icon: typeof Bell; path: string; mobile?: boolean }) {
  const on = href === "/account" ? path === href : path.startsWith(href);
  return (
    <Link href={href} aria-current={on ? "page" : undefined} className={cn(mobile ? "flex min-w-[4.5rem] flex-1 flex-col items-center gap-0.5 py-2 text-xs font-semibold" : "flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium", on ? "text-brand" : "text-white/60 hover:text-white", !mobile && on && "bg-brand/10")}>
      <I className={mobile ? "h-5 w-5" : "h-4 w-4"} aria-hidden />{mobile ? label.split(" ")[0] : label}
    </Link>
  );
}

export function AccountShell({ children }: { children: ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false } } }));
  return <QueryClientProvider client={qc}><Guard>{children}</Guard></QueryClientProvider>;
}
