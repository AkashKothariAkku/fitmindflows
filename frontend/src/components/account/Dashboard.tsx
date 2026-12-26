"use client";
import Link from "next/link";
import { CalendarDays, Flame, Gift, QrCode, Ticket } from "lucide-react";
import { Badge } from "@/components/ui/Card";
import { buttonClass } from "@/components/ui/Button";
import { daysBetween, fmtDate, fmtTime } from "@/lib/format";
import type { AttendanceRow, Booking, NotificationItem, ReferralMe, Subscription } from "@/lib/types";
import { useMe } from "./Shell";
import { Loading, Muted, PageTitle, Panel, statusTone, useGet, useList } from "./kit";

export function streakOf(rows: AttendanceRow[]) {
  const days = new Set(rows.map((r) => new Date(r.checked_in_at).toDateString()));
  let n = 0; const d = new Date();
  if (!days.has(d.toDateString())) d.setDate(d.getDate() - 1);
  while (days.has(d.toDateString())) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export function DashboardView() {
  const me = useMe();
  const subs = useList<Subscription>("/me/subscriptions");
  const bookings = useList<Booking>("/me/bookings");
  const att = useList<AttendanceRow>("/me/attendance");
  const notes = useList<NotificationItem>("/me/notifications");
  const referral = useGet<ReferralMe>("/me/referral"); // hidden below if this 404s (endpoint not deployed yet)
  const checklist = useGet<{ checked_in_today: boolean; pending_count: number }>("/me/daily-checklist");
  const active = subs.data?.find((s) => s.status === "active") ?? subs.data?.find((s) => s.status === "frozen");
  const left = active ? Math.max(0, daysBetween(new Date(), active.end_date)) : 0;
  const total = active ? Math.max(1, daysBetween(active.start_date, active.end_date)) : 1;
  const next = bookings.data?.filter((b) => ["booked", "waitlist"].includes(b.status) && b.session && new Date(b.session.starts_at) > new Date()).sort((a, b) => a.session!.starts_at.localeCompare(b.session!.starts_at))[0];
  const unread = notes.data?.filter((n) => !n.is_read).length ?? 0;
  return (
    <>
      <PageTitle title={`Hi, ${me.data?.full_name?.split(" ")[0] ?? "member"}`} sub="Here is your fitness snapshot." action={<Link href="/classes" className={buttonClass({ size: "sm" })}>Book a class</Link>} />
      {checklist.data && checklist.data.pending_count > 0 && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-3 text-sm text-amber-100">
          <span><strong>{checklist.data.checked_in_today ? "Checked in today!" : "Today's Plan:"}</strong> {checklist.data.pending_count} workout/diet items pending — mark them done!</span>
          <Link href="/account/coaching" className={buttonClass({ size: "sm" })}>Open Checklist</Link>
        </div>
      )}
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="Membership" className="lg:col-span-2" action={<Link href="/account/membership" className="inline-block rounded px-1 py-2 -my-2 text-sm text-brand hover:underline">Manage</Link>}>
          {subs.isLoading ? <Loading rows={1} /> : active ? (
            <div>
              <div className="flex flex-wrap items-center gap-3"><span className="font-display text-2xl font-bold text-white">{active.plan?.name ?? active.plan_name ?? "Membership"}</span><Badge tone={statusTone(active.status)} className="capitalize">{active.status}</Badge></div>
              <p className="mt-1 text-sm text-white/60">{active.branch?.name} · valid till {fmtDate(active.end_date)}</p>
              <div className="mt-5 h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={left} aria-valuemin={0} aria-valuemax={total} aria-label="Days remaining"><div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, (left / total) * 100)}%` }} /></div>
              <p className="mt-2 text-sm text-white/70"><b className="text-white">{left}</b> days left</p>
              {left <= 7 && <Link href={`/account/checkout${active.plan?.slug ? `?plan=${active.plan.slug}` : ""}`} className={buttonClass({ size: "sm", className: "mt-4" })}>Renew now</Link>}
            </div>
          ) : (<div><p className="text-white/70">You do not have an active membership.</p><Link href="/memberships" className={buttonClass({ size: "sm", className: "mt-4" })}>Choose a plan</Link></div>)}
        </Panel>
        <Panel title="Streak"><div className="flex items-center gap-3"><Flame className="h-10 w-10 text-brand" aria-hidden /><div><p className="font-display text-4xl font-bold text-white">{att.data ? streakOf(att.data) : "-"}</p><Muted>day streak</Muted></div></div>
          <Link href="/account/attendance" className="mt-2 inline-flex items-center gap-2 rounded px-1 py-2 text-sm text-brand hover:underline"><QrCode className="h-4 w-4" aria-hidden />Show check-in QR</Link></Panel>
        <Panel title="Next class" action={<Link href="/account/classes" className="inline-block rounded px-1 py-2 -my-2 text-sm text-brand hover:underline">All bookings</Link>}>
          {bookings.isLoading ? <Loading rows={1} /> : next?.session ? (<div><p className="font-semibold text-white">{next.session.title ?? next.session.program?.title}</p><p className="mt-1 flex items-center gap-2 text-sm text-white/60"><CalendarDays className="h-4 w-4" aria-hidden />{fmtDate(next.session.starts_at, { weekday: "short", day: "numeric", month: "short" })} · {fmtTime(next.session.starts_at)}</p></div>) : <Muted>No upcoming classes. <Link className="text-brand underline" href="/classes">Browse the schedule</Link>.</Muted>}
        </Panel>
        <Panel title="Notifications" className="lg:col-span-2" action={<Link href="/account/notifications" className="inline-block rounded px-1 py-2 -my-2 text-sm text-brand hover:underline">View all{unread ? ` (${unread})` : ""}</Link>}>
          {notes.isLoading ? <Loading rows={2} /> : (notes.data ?? []).length ? <ul className="divide-y divide-white/10">{notes.data!.slice(0, 3).map((n) => <li key={n.id} className="py-3"><p className="text-sm font-semibold text-white">{n.title}</p>{n.body && <p className="text-sm text-white/60">{n.body}</p>}</li>)}</ul> : <Muted>You are all caught up.</Muted>}
        </Panel>
        {referral.data && (
          <Panel title="Refer &amp; earn" action={<Link href="/account/referrals" className="inline-block rounded px-1 py-2 -my-2 text-sm text-brand hover:underline">Share link</Link>}>
            <div className="flex items-center gap-3"><Gift className="h-10 w-10 text-brand" aria-hidden /><div><p className="font-display text-4xl font-bold text-white">{referral.data.reward_days_earned ?? 0}</p><Muted>free days earned · {referral.data.referred_count ?? 0} invited</Muted></div></div>
          </Panel>
        )}
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        {[["/account/progress", "Log progress"], ["/account/plans", "My workout plan"], ["/account/payments", "Invoices"]].map(([h, l]) => <Link key={h} href={h} className="rounded-2xl border border-white/10 p-4 text-center text-sm font-semibold text-white/80 hover:border-brand hover:text-brand"><Ticket className="mx-auto mb-1 h-5 w-5" aria-hidden />{l}</Link>)}
      </div>
    </>
  );
}
