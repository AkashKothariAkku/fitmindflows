"use client";
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import { addDays, format } from "date-fns";
import { Download } from "lucide-react";
import { api, clientCsv, Row } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import { humanize, inr, num } from "@/lib/admin/util";
import { Button, Card, CardHeader, EmptyState, PageHeader, Skeleton, Tabs } from "./ui";
import { Forbidden } from "./Shell";

// recharts is ~100kB: loaded on demand so it stays out of the route first-load JS
const ReportChart = dynamic(() => import("./charts").then((m) => m.ReportChart), { ssr: false, loading: () => <Skeleton className="h-72" /> });

/* ---------------- Reports ---------------- */
const REPORTS = [{ id: "revenue", label: "Revenue" }, { id: "leads", label: "Leads" }, { id: "attendance", label: "Attendance" }, { id: "retention", label: "Retention" }];
export function ReportsPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState("revenue");
  const [from, setFrom] = useState(format(addDays(new Date(), -30), "yyyy-MM-dd"));
  const [to, setTo] = useState(format(new Date(), "yyyy-MM-dd"));
  const q = useQuery({ queryKey: ["report", tab, from, to], queryFn: () => api.get<Row>(`/admin/reports/${tab}`, { from, to }), enabled: can("reports:read") });
  const { summary, series, tables } = useMemo(() => {
    const d = q.data ?? {};
    const summary: [string, unknown][] = [];
    const tables: [string, Row[]][] = [];
    const walk = (o: Row, prefix = "") => Object.entries(o).forEach(([k, v]) => {
      if (Array.isArray(v) && v.length && typeof v[0] === "object") tables.push([prefix + k, v as Row[]]);
      else if (v && typeof v === "object" && !Array.isArray(v) && !prefix) walk(v as Row, k + ".");
      else if (!Array.isArray(v) && typeof v !== "object") summary.push([prefix + k, v]);
    });
    if (Array.isArray(d)) tables.push(["data", d as Row[]]); else walk(d);
    return { summary, tables, series: tables[0]?.[1] };
  }, [q.data]);
  if (!can("reports:read")) return <Forbidden required="reports:read" />;
  const xKey = series ? Object.keys(series[0]).find((k) => typeof series[0][k] === "string") ?? Object.keys(series[0])[0] : "";
  const yKeys = series ? Object.keys(series[0]).filter((k) => typeof series[0][k] === "number" && k !== xKey).slice(0, 3) : [];
  const money = (k: string) => /amount|revenue|total_paid|sales|price/i.test(k) || (tab === "revenue" && /^(total|refunded)$/.test(k));
  const colors = ["#f99c00", "#3b82f6", "#16a34a"];
  return (
    <div className="space-y-4">
      <PageHeader title="Reports" actions={<>
        <input type="date" className="a-input !w-auto" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" /><span className="a-muted">to</span><input type="date" className="a-input !w-auto" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
        <Button disabled={!tables.length} onClick={() => tables.forEach(([n, rows]) => clientCsv(rows, `${tab}-${n}-${from}_${to}.csv`))}><Download size={14} />CSV</Button></>} />
      <Tabs value={tab} onChange={setTab} tabs={REPORTS} />
      {q.isLoading ? <Skeleton className="h-72" /> : q.error ? <Card className="p-6 text-center text-red-500">{(q.error as Error).message}</Card> : <>
        {summary.length > 0 && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{summary.filter(([k]) => k !== "from" && k !== "to").slice(0, 8).map(([k, v]) => <Card key={k} className="p-4"><p className="a-muted text-[11.5px] font-semibold uppercase">{humanize(k.replace(/\./g, " "))}</p><p className="mt-1 font-display text-2xl font-bold">{typeof v === "number" ? (money(k) ? inr(v) : num(v)) : String(v)}</p></Card>)}</div>}
        {series && yKeys.length > 0 && <Card><CardHeader title={humanize(tables[0][0])} /><div className="h-72 p-3" role="img" aria-label={`${humanize(tables[0][0])} chart - the same data is listed in the table below`}><ReportChart kind={tab === "revenue" || tab === "attendance" ? "line" : "bar"} data={series} xKey={xKey} yKeys={yKeys} colors={colors} /></div></Card>}
        {tables.map(([name, rows]) => <Card key={name}><CardHeader title={humanize(name)} sub={`${rows.length} rows`} /><div className="a-scroll a-hscroll max-h-96 overflow-y-auto" tabIndex={0} role="region" aria-label={humanize(name)}><table className="a-table"><thead><tr>{Object.keys(rows[0]).filter((k) => typeof rows[0][k] !== "object").map((k) => <th key={k}>{humanize(k)}</th>)}</tr></thead><tbody>{rows.slice(0, 200).map((r, i) => <tr key={i}>{Object.keys(rows[0]).filter((k) => typeof rows[0][k] !== "object").map((k) => <td key={k}>{typeof r[k] === "number" && money(k) ? inr(r[k]) : String(r[k] ?? "-")}</td>)}</tr>)}</tbody></table></div></Card>)}
        {!summary.length && !tables.length && <Card><EmptyState title="No data for this range" /></Card>}
      </>}
    </div>
  );
}

