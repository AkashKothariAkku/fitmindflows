"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { Activity, IndianRupee, Target, UserCheck, UsersRound, Hourglass } from "lucide-react";
import { api, Row } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import { Badge, Card, CardHeader, EmptyState, PageHeader, Skeleton } from "./ui";
import { Forbidden } from "./Shell";
import { fdate, humanize, inr, num, pick, asArr } from "@/lib/admin/util";


function Kpi({ label, value, sub, icon, href }: { label: string; value: React.ReactNode; sub?: string; icon: React.ReactNode; href?: string }) {
  const body = (
    <Card className="h-full p-3 transition-transform hover:-translate-y-0.5 sm:p-4">
      <div className="flex items-center justify-between gap-1"><span className="a-muted text-[11px] font-semibold uppercase tracking-wide sm:text-[12px]">{label}</span><span className="a-accent">{icon}</span></div>
      <p className="mt-2 break-words font-display text-[22px] font-bold leading-none tracking-tight sm:text-[28px]">{value}</p>
      {sub && <p className="a-muted mt-1.5 text-[12px]">{sub}</p>}
    </Card>);
  return href ? <Link href={href} className="block">{body}</Link> : body;
}
// recharts is loaded on demand (own chunk) so the dashboard first-load JS stays small
const RevenueChart = dynamic(() => import("./charts").then((m) => m.RevenueChart), { ssr: false, loading: () => <Skeleton className="h-full w-full" /> });
const CheckinsChart = dynamic(() => import("./charts").then((m) => m.CheckinsChart), { ssr: false, loading: () => <Skeleton className="h-full w-full" /> });

export function Heatmap({ data }: { data: Row[] }) {
  const hours = Array.from({ length: 18 }, (_, i) => i + 5);
  const grid: Record<number, number> = {};
  let max = 0;
  data.forEach((d) => { const h = Number(pick(d, "hour", "h") ?? 0); const c = Number(pick(d, "count", "value", "n") ?? 0); grid[h] = (grid[h] ?? 0) + c; max = Math.max(max, grid[h]); });
  return (
    <div className="a-hscroll" tabIndex={0} role="region" aria-label="Check-ins by hour of day"><div className="min-w-[360px]">
      <div className="grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${hours.length}, 1fr)` }}>
        {hours.map((h) => { const c = grid[h] ?? 0; return <div key={h} title={`${h}:00 - ${c} check-ins`} className="flex h-16 items-end justify-center rounded-[4px] pb-1 text-[10px] font-semibold" style={{ background: c ? `rgba(249,156,0,${0.15 + 0.85 * (c / (max || 1))})` : "var(--hover)", color: c && c / (max || 1) > 0.5 ? "#0b0b0c" : "var(--muted)" }}>{c || ""}</div>; })}
        {hours.map((h) => <span key={h} className="a-muted text-center text-[10px]">{h}</span>)}
      </div></div></div>
  );
}

export function Dashboard() {
  const { can, user } = useAuth();
  const q = useQuery({ queryKey: ["dashboard"], queryFn: () => api.get("/admin/dashboard/stats"), refetchInterval: 60_000, enabled: can("dashboard:read") });
  const exp = useQuery({
    queryKey: ["dashboard", "expiring"], enabled: can("members:read"),
    queryFn: async () => asArr((await api.get("/admin/members", { status: "active", page_size: 200 })).items).filter((m) => Number(pick(m, "active_subscription.days_left") ?? 99) <= 7).sort((a, b) => Number(pick(a, "active_subscription.days_left")) - Number(pick(b, "active_subscription.days_left"))),
  });
  const peak = useQuery({
    queryKey: ["dashboard", "peak"], enabled: can("reports:read"),
    queryFn: () => api.get("/admin/reports/attendance", { from: new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10) }),
  });
  if (!can("dashboard:read")) return <Forbidden required="dashboard:read" />;
  const s = q.data;
  const charts = pick(s, "charts") as Row | undefined;
  const revenue = asArr(pick(charts, "revenue", "revenue_daily") ?? pick(s, "revenue_chart", "revenue_series"));
  const attChart = asArr(pick(charts, "attendance"));
  const topPlans = asArr(pick(charts, "top_plans"));
  const recentLeads = asArr(pick(s, "recent_leads"));
  const funnel = asArr(pick(charts, "leads_by_status", "leads_funnel"));
  const byHour = asArr(pick(peak.data, "by_hour"));
  const expiring = exp.data ?? [];
  const kMembers = pick(s, "members.active", "active_members", "members_active", "members.total", "members");
  const kRevenue = pick(s, "revenue_mtd", "revenue.mtd", "revenue");
  const kLeads = pick(s, "new_leads", "leads.new", "leads_new");
  const kExpCount = typeof pick(s, "expiring") === "number" ? pick(s, "expiring") : pick(s, "expiring_count");
  const kAtt = pick(s, "attendance_today", "attendance.today");
  const rk = (r: Row) => String(pick(r, "date", "day", "label", "month", "period") ?? "");
  const rv = (r: Row) => Number(pick(r, "amount", "revenue", "total", "value") ?? 0);
    const shortLabel = (v: string) => (/^\d{4}-\d{2}-\d{2}/.test(v) ? fdate(v, "dd MMM") : v);

  return (
    <div className="space-y-4">
      <PageHeader title={`Welcome back${user?.full_name ? `, ${String(user.full_name).split(" ")[0]}` : ""}`} sub="Here's what's happening across FitMindFlows today." />
      {q.error && <Card className="p-4 text-red-500">Could not load stats: {(q.error as Error).message}</Card>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {q.isLoading ? Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-24" />) : <>
          <Kpi label="Active members" value={kMembers != null ? num(typeof kMembers === "object" ? pick(kMembers as Row, "active", "total") : kMembers) : "-"} icon={<UsersRound size={18} />} href="/admin/members" sub={pick(s, "members.new_this_month", "new_members_mtd") != null ? `+${pick(s, "members.new_this_month", "new_members_mtd")} this month` : undefined} />
          <Kpi label="Revenue (MTD)" value={kRevenue != null ? inr(kRevenue) : "-"} icon={<IndianRupee size={18} />} href="/admin/payments" />
          <Kpi label="New leads" value={kLeads != null ? num(kLeads) : "-"} icon={<Target size={18} />} href="/admin/leads" />
          <Kpi label="Expiring soon" value={kExpCount != null ? num(kExpCount) : "-"} icon={<Hourglass size={18} />} sub="next 7 days" href="/admin/members" />
          <Kpi label="Check-ins today" value={kAtt != null ? num(kAtt) : "-"} icon={<UserCheck size={18} />} href="/admin/checkin" />
        </>}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardHeader title="Revenue" sub="Paid payments over time" />
          <div className="h-64 p-3">{revenue.length ? <div role="img" aria-label="Revenue over time" className="h-full"><RevenueChart data={revenue.map((r) => ({ k: shortLabel(rk(r)), v: rv(r) }))} /></div> : <EmptyState title={q.isLoading ? "Loading..." : "No revenue data yet"} icon={<Activity size={28} />} />}</div></Card>
        <Card><CardHeader title="Leads funnel" />
          <div className="space-y-2.5 p-4">{funnel.length ? (() => { const mx = Math.max(...funnel.map((f) => Number(pick(f, "count", "value") ?? 0)), 1); return funnel.map((f) => { const n = Number(pick(f, "count", "value") ?? 0); const st = String(pick(f, "status", "stage", "label") ?? ""); return (
            <div key={st}><div className="mb-1 flex justify-between text-[12px]"><span>{humanize(st)}</span><b>{num(n)}</b></div><div className="h-2.5 overflow-hidden rounded bg-[var(--hover)]"><div className="h-full rounded" style={{ width: `${(n / mx) * 100}%`, background: st === "converted" ? "#16a34a" : st === "lost" ? "#dc2626" : "#f99c00" }} /></div></div>); }); })() : <EmptyState title="No leads yet" />}</div></Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card><CardHeader title="Check-ins" sub="Last 30 days" />
          <div className="h-56 p-3">{attChart.length ? <div role="img" aria-label="Check-ins per day" className="h-full"><CheckinsChart data={attChart.map((r) => ({ k: shortLabel(rk(r)), v: rv(r) }))} /></div> : <EmptyState title="No data yet" />}</div></Card>
        <Card><CardHeader title="Peak hours" sub="Check-ins by hour (IST), last 30 days" /><div className="p-4">{byHour.length ? <Heatmap data={byHour} /> : <EmptyState title={can("reports:read") ? "No attendance data yet" : "Needs reports access"} />}</div></Card>
        <Card><CardHeader title="Top plans" />
          <ul className="divide-y divide-[var(--line)]">{topPlans.map((p) => <li key={String(p.plan)} className="flex items-center justify-between px-4 py-2.5"><span>{String(p.plan)}</span><span className="a-muted text-[12px]">{num(p.subscriptions)} subs - <b className="text-[var(--fg)]">{inr(p.revenue)}</b></span></li>)}{!topPlans.length && <li><EmptyState title="No subscriptions yet" /></li>}</ul></Card>
      </div>
      {recentLeads.length > 0 && <Card><CardHeader title="Recent leads" actions={<Link href="/admin/leads" className="a-btn a-btn-sm">Open CRM</Link>} />
        <div className="a-hscroll" tabIndex={0} role="region" aria-label="Recent leads"><table className="a-table"><thead><tr><th>Name</th><th>Type</th><th>Phone</th><th>Status</th><th>When</th></tr></thead><tbody>{recentLeads.map((l) => <tr key={String(l.id)}><td className="font-semibold">{String(l.name)}</td><td><Badge>{String(l.type)}</Badge></td><td>{String(l.phone ?? "-")}</td><td><Badge>{String(l.status)}</Badge></td><td className="a-muted">{fdate(String(l.created_at), "dd MMM, h:mm a")}</td></tr>)}</tbody></table></div></Card>}
      <Card><CardHeader title="Expiring memberships" sub="Follow up before they lapse" actions={<Link href="/admin/members" className="a-btn a-btn-sm">All members</Link>} />
        {expiring.length ? <div className="a-hscroll" tabIndex={0} role="region" aria-label="Expiring memberships"><table className="a-table"><thead><tr><th>Member</th><th>Plan</th><th>Ends</th><th>Phone</th></tr></thead><tbody>
          {expiring.slice(0, 10).map((e, i) => { return <tr key={String(e.id ?? i)}><td><Link href={`/admin/members/${String(e.id)}`} className="font-semibold hover:underline">{String(e.full_name ?? "-")}</Link></td><td>{String(pick(e, "active_subscription.plan_name") ?? "-")}</td><td><Badge tone="warn">{fdate(String(pick(e, "active_subscription.end_date") ?? ""))} ({String(pick(e, "active_subscription.days_left"))}d)</Badge></td><td>{String(e.phone ?? "-")}</td></tr>; })}</tbody></table></div>
          : <EmptyState title="No memberships expiring soon" />}</Card>
    </div>
  );
}
