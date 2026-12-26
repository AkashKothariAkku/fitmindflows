"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, Gift, Search, Sparkles, Trophy } from "lucide-react";
import { api, ApiError, asPaged, Row } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import { num, pick } from "@/lib/admin/util";
import { Card, CardHeader, EmptyState, Input, PageHeader, Select, Skeleton } from "./ui";
import { DataTable, Pagination } from "./DataTable";
import { Forbidden } from "./Shell";

const is404 = (e: unknown) => e instanceof ApiError && [404, 405, 501].includes(e.status);

function Stat({ label, value, icon, sub }: { label: string; value: React.ReactNode; icon: React.ReactNode; sub?: string }) {
  return (
    <Card className="h-full p-3 sm:p-4">
      <div className="flex items-center justify-between gap-1"><span className="a-muted text-[11px] font-semibold uppercase tracking-wide sm:text-[12px]">{label}</span><span className="a-accent" aria-hidden="true">{icon}</span></div>
      <p className="mt-2 font-display text-[22px] font-bold leading-none tracking-tight sm:text-[28px]">{value}</p>
      {sub && <p className="a-muted mt-1.5 text-[12px]">{sub}</p>}
    </Card>
  );
}

/** Admin view of member referrals: KPI cards, top referrers and a filterable list. Degrades to a notice if the API is not deployed yet. */
export function ReferralsPage() {
  const { can } = useAuth();
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => { const t = setTimeout(() => { setDq(q); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  const allowed = can("referrals:read");
  const stats = useQuery({ queryKey: ["referrals", "stats"], enabled: allowed, retry: false, queryFn: () => api.get<Row>("/admin/referrals/stats") });
  const params = { page, page_size: 20, q: dq, status, sort: "-created_at" };
  const list = useQuery({ queryKey: ["referrals", "list", params], enabled: allowed, retry: false, placeholderData: keepPreviousData, queryFn: async () => asPaged(await api.get("/admin/referrals", params)) });
  if (!allowed) return <Forbidden required="referrals:read" />;

  const unavailable = is404(list.error) && (is404(stats.error) || stats.isLoading || !stats.data);
  const s = stats.data;
  const top = (Array.isArray(s?.top_referrers) ? s!.top_referrers : []) as Row[];
  const topMax = Math.max(1, ...top.map((t) => Number(t.count ?? 0)));
  return (
    <div className="space-y-4">
      <PageHeader title="Referrals" sub={list.data ? `${list.data.total.toLocaleString("en-IN")} referrals` : "Members who brought in friends, and the rewards earned"} />
      {unavailable ? (
        <Card><EmptyState icon={<Gift size={40} />} title="Referrals are not available on this server yet" hint="The referrals API (GET /admin/referrals) returned 404. Once the backend is updated this screen fills in automatically. Reward settings can already be edited under Settings > Referrals." /></Card>
      ) : (<>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {stats.isLoading ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />) : <>
            <Stat label="Total referrals" value={s ? num(s.total) : "-"} icon={<Gift size={18} />} />
            <Stat label="Rewarded" value={s ? num(s.rewarded) : "-"} icon={<CheckCircle2 size={18} />} />
            <Stat label="Pending" value={s ? num(s.pending) : "-"} icon={<Clock size={18} />} sub="waiting for a first purchase" />
            <Stat label="Reward days given" value={s ? num(pick(s, "reward_days_total", "reward_days_granted") ?? 0) : "-"} icon={<Sparkles size={18} />} sub={pick(s, "reward_days_per_referral") != null ? `${pick(s, "reward_days_per_referral")} days per referral` : undefined} />
          </>}
        </div>
        <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
          <Card className="h-fit min-w-0 lg:col-start-2 lg:row-start-1">
            <CardHeader title="Top referrers" actions={<Trophy size={16} className="a-muted" aria-hidden="true" />} />
            {stats.isLoading ? <div className="p-4"><Skeleton className="h-16" /></div> : top.length ? (
              <ol className="space-y-3 p-4">{top.slice(0, 10).map((t, i) => (
                <li key={`${t.name}-${i}`}><div className="mb-1 flex justify-between gap-2 text-[13px]"><span className="min-w-0 truncate"><span className="a-muted mr-1.5">{i + 1}.</span>{String(t.name ?? "-")}</span><b>{num(t.count)}</b></div>
                  <div className="h-2 overflow-hidden rounded bg-[var(--hover)]"><div className="h-full rounded" style={{ width: `${(Number(t.count ?? 0) / topMax) * 100}%`, background: "var(--accent)" }} /></div></li>))}</ol>
            ) : <EmptyState title="No referrers yet" />}
          </Card>
          <Card className="min-w-0 lg:col-start-1 lg:row-start-1">
            <div className="a-bb flex flex-wrap gap-2 p-3">
              <div className="relative min-w-[200px] flex-1"><Search size={14} className="a-muted absolute left-2.5 top-3" aria-hidden="true" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search referrer, referee or code..." className="!pl-8" aria-label="Search referrals" /></div>
              <Select className="!w-auto" aria-label="Status" value={status} placeholder="All statuses" options={["pending", "rewarded"]} onChange={(e) => { setStatus(e.target.value); setPage(1); }} />
            </div>
            {list.error && !is404(list.error) ? <p className="p-6 text-center text-red-500" role="alert">{(list.error as Error).message}</p> : (
              <DataTable id="referrals" rows={list.data?.items ?? []} loading={list.isLoading}
                empty={<EmptyState icon={<Gift size={32} />} title="No referrals yet" hint="They appear here when a member signs up with another member's referral code." />}
                columns={[{ key: "referrer_name", label: "Referrer" }, { key: "referee_name", label: "Referred member" }, { key: "code_used", label: "Code" }, { key: "status", label: "Status", kind: "badge" }, { key: "reward_days", label: "Reward days" }, { key: "rewarded_at", label: "Rewarded", kind: "datetime" }, { key: "created_at", label: "Referred on", kind: "datetime" }]}
                rowActions={(r) => r.referrer_id ? <Link href={`/admin/members/${r.referrer_id}`} className="a-btn a-btn-sm">Referrer</Link> : null} />)}
            {list.data && <Pagination page={page} pageSize={20} total={list.data.total} onPage={setPage} />}
          </Card>
        </div>
      </>)}
    </div>
  );
}
