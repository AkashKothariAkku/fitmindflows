"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Flame } from "lucide-react";
import { Badge, EmptyState } from "@/components/ui/Card";
import { Button, buttonClass } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/Form";
import { useToast } from "@/components/ui/Toast";
import { api, errMsg } from "@/lib/auth";
import { fmtDate, fmtTime } from "@/lib/format";
import type { AttendanceRow, Booking, ProgressLog } from "@/lib/types";
import { streakOf } from "./Dashboard";
import { Loading, Muted, PageTitle, Panel, statusTone, useGet, useList } from "./kit";

/* ---------- classes ---------- */
export function ClassesView() {
  const bookings = useList<Booking>("/me/bookings"); const qc = useQueryClient(); const { toast } = useToast();
  const cancel = useMutation({
    mutationFn: (id: string) => api(`/me/bookings/${id}`, { method: "DELETE" }),
    onSuccess: () => { toast("Booking cancelled."); void qc.invalidateQueries({ queryKey: ["list", "/me/bookings"] }); }, onError: (e) => toast(errMsg(e), "error"),
  });
  const now = Date.now();
  const rows = (bookings.data ?? []).filter((b) => b.session);
  const upcoming = rows.filter((b) => new Date(b.session!.starts_at).getTime() >= now && ["booked", "waitlist"].includes(b.status)).sort((a, b) => a.session!.starts_at.localeCompare(b.session!.starts_at));
  const past = rows.filter((b) => !upcoming.includes(b)).sort((a, b) => b.session!.starts_at.localeCompare(a.session!.starts_at));
  const Row = ({ b, can }: { b: Booking; can?: boolean }) => (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div><p className="font-semibold text-white">{b.session!.title ?? b.session!.program?.title}</p><p className="text-sm text-white/60">{fmtDate(b.session!.starts_at, { weekday: "short", day: "numeric", month: "short" })} · {fmtTime(b.session!.starts_at)}{b.session!.branch?.name ? ` · ${b.session!.branch.name}` : ""}</p></div>
      <div className="flex items-center gap-2"><Badge tone={statusTone(b.status)} className="capitalize">{b.status.replace("_", " ")}</Badge>{can && <Button size="sm" variant="outline" loading={cancel.isPending && cancel.variables === b.id} onClick={() => cancel.mutate(b.id)}>Cancel</Button>}</div>
    </li>
  );
  return (
    <>
      <PageTitle title="Classes" sub="Your bookings and history." action={<Link href="/classes" className={buttonClass({ size: "sm" })}>Book a class</Link>} />
      {bookings.isLoading ? <Loading /> : (<div className="space-y-5">
        <Panel title="Upcoming">{upcoming.length ? <ul className="divide-y divide-white/10">{upcoming.map((b) => <Row key={b.id} b={b} can />)}</ul> : <Muted>No upcoming bookings.</Muted>}</Panel>
        <Panel title="History">{past.length ? <ul className="divide-y divide-white/10">{past.slice(0, 30).map((b) => <Row key={b.id} b={b} />)}</ul> : <Muted>Your attended classes will show up here.</Muted>}</Panel>
      </div>)}
    </>
  );
}

/* ---------- attendance + QR ---------- */
export function AttendanceView() {
  const att = useList<AttendanceRow>("/me/attendance");
  const qr = useGet<Record<string, string>>("/me/qr");
  const [img, setImg] = useState("");
  const token = qr.data?.token ?? qr.data?.qr_token ?? qr.data?.qr ?? qr.data?.check_in_token;
  useEffect(() => { if (token) void import("qrcode").then((m) => m.toDataURL(token, { width: 320, margin: 1, color: { dark: "#0b0b0c", light: "#ffffff" } })).then(setImg); }, [token]);
  const month = useMemo(() => {
    const d = new Date(), y = d.getFullYear(), m = d.getMonth(), days = new Date(y, m + 1, 0).getDate();
    const set = new Set((att.data ?? []).filter((r) => { const x = new Date(r.checked_in_at); return x.getMonth() === m && x.getFullYear() === y; }).map((r) => new Date(r.checked_in_at).getDate()));
    return { days, set, label: fmtDate(d, { month: "long", year: "numeric" }), offset: new Date(y, m, 1).getDay() };
  }, [att.data]);
  return (
    <>
      <PageTitle title="Attendance" sub="Scan your QR at the front desk to check in." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Check-in QR"><div className="flex flex-col items-center gap-3">
          {img ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={img} alt="Your personal check-in QR code" width={220} height={220} className="rounded-xl bg-paper p-2" /> : qr.isLoading ? <div className="h-56 w-56 animate-pulse rounded-xl bg-white/10" /> : <Muted>QR is unavailable right now.</Muted>}
          <Muted>Show this code to the front desk or scanner.</Muted></div></Panel>
        <Panel title={month.label} action={<span className="flex items-center gap-1 text-sm text-brand"><Flame className="h-4 w-4" aria-hidden />{att.data ? streakOf(att.data) : 0} day streak</span>}>
          <div className="grid grid-cols-7 gap-1.5 text-center text-xs" role="grid" aria-label="Attendance calendar">
            {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <span key={i} className="text-white/60">{d}</span>)}
            {Array.from({ length: month.offset }, (_, i) => <span key={`o${i}`} />)}
            {Array.from({ length: month.days }, (_, i) => <span key={i} title={month.set.has(i + 1) ? "Attended" : undefined} className={`flex aspect-square items-center justify-center rounded-lg ${month.set.has(i + 1) ? "bg-brand font-bold text-ink" : "bg-white/5 text-white/60"}`}>{i + 1}</span>)}
          </div>
        </Panel>
      </div>
      <Panel title="Recent check-ins" className="mt-5">{att.isLoading ? <Loading rows={2} /> : (att.data ?? []).length ? (
        <ul className="divide-y divide-white/10">{att.data!.slice(0, 15).map((r) => <li key={r.id} className="flex justify-between py-3 text-sm"><span className="text-white">{fmtDate(r.checked_in_at, { weekday: "short", day: "numeric", month: "short" })} · {fmtTime(r.checked_in_at)}</span><span className="text-white/60">{r.branch?.name} {r.method ? `· ${r.method}` : ""}</span></li>)}</ul>) : <Muted>No check-ins yet.</Muted>}</Panel>
    </>
  );
}

/* ---------- progress ---------- */
const FIELDS: [keyof ProgressLog, string][] = [["weight_kg", "Weight (kg)"], ["body_fat", "Body fat %"], ["chest", "Chest (cm)"], ["waist", "Waist (cm)"], ["hips", "Hips (cm)"], ["arms", "Arms (cm)"], ["thighs", "Thighs (cm)"]];
export function ProgressView() {
  const logs = useList<ProgressLog>("/me/progress"); const qc = useQueryClient(); const { toast } = useToast();
  const [f, setF] = useState<Record<string, string>>({ date: new Date().toISOString().slice(0, 10) });
  const add = useMutation({
    mutationFn: () => api("/me/progress", { body: Object.fromEntries(Object.entries(f).filter(([, v]) => v !== "").map(([k, v]) => [k, ["date", "notes"].includes(k) ? v : Number(v)])) }),
    onSuccess: () => { toast("Progress saved."); setF({ date: new Date().toISOString().slice(0, 10) }); void qc.invalidateQueries({ queryKey: ["list", "/me/progress"] }); }, onError: (e) => toast(errMsg(e), "error"),
  });
  const data = useMemo(() => [...(logs.data ?? [])].sort((a, b) => a.date.localeCompare(b.date)).map((l) => ({ ...l, label: fmtDate(l.date, { day: "numeric", month: "short" }) })), [logs.data]);
  const first = data.find((d) => d.weight_kg)?.weight_kg, last = [...data].reverse().find((d) => d.weight_kg)?.weight_kg;
  return (
    <>
      <PageTitle title="Progress" sub="Track your body metrics and see the trend." />
      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <Panel title="Trend" action={first && last ? <Badge tone={last <= first ? "success" : "neutral"}>{(last - first).toFixed(1)} kg</Badge> : undefined}>
          {logs.isLoading ? <Loading rows={2} /> : data.length > 1 ? (
            <div className="h-72 w-full" role="img" aria-label="Line chart of weight and body fat over time">
              <ResponsiveContainer><LineChart data={data} margin={{ left: -10, right: 8, top: 8 }}>
                <CartesianGrid stroke="rgba(255,255,255,.08)" vertical={false} /><XAxis dataKey="label" stroke="#86868b" fontSize={12} /><YAxis stroke="#86868b" fontSize={12} domain={["auto", "auto"]} />
                <Tooltip contentStyle={{ background: "#1d1d20", border: "1px solid rgba(255,255,255,.1)", borderRadius: 12 }} /><Legend />
                <Line type="monotone" dataKey="weight_kg" name="Weight (kg)" stroke="#f99c00" strokeWidth={2.5} dot={{ r: 3 }} connectNulls />
                <Line type="monotone" dataKey="body_fat" name="Body fat %" stroke="#38bdf8" strokeWidth={2} dot={{ r: 3 }} connectNulls />
              </LineChart></ResponsiveContainer></div>
          ) : <EmptyState title="Log two entries to see your chart" />}
        </Panel>
        <Panel title="Add entry">
          <form onSubmit={(e) => { e.preventDefault(); add.mutate(); }} className="grid grid-cols-2 gap-3">
            <Input label="Date" type="date" required wrapperClassName="col-span-2" value={f.date ?? ""} onChange={(e) => setF({ ...f, date: e.target.value })} />
            {FIELDS.map(([k, l]) => <Input key={k} label={l} type="number" step="0.1" min="0" value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} />)}
            <Textarea label="Notes" rows={2} wrapperClassName="col-span-2" value={f.notes ?? ""} onChange={(e) => setF({ ...f, notes: e.target.value })} />
            <Button type="submit" full loading={add.isPending} className="col-span-2">Save entry</Button>
          </form>
        </Panel>
      </div>
      {data.length > 0 && <Panel title="History" className="mt-5"><div className="overflow-x-auto"><table className="w-full min-w-[32rem] text-left text-sm"><thead className="text-white/60"><tr><th className="py-2 pr-4 font-medium">Date</th>{FIELDS.slice(0, 5).map(([, l]) => <th key={l} className="py-2 pr-4 font-medium">{l}</th>)}</tr></thead>
        <tbody className="divide-y divide-white/10">{[...data].reverse().map((d, i) => <tr key={i}><td className="py-2 pr-4 text-white">{fmtDate(d.date)}</td>{FIELDS.slice(0, 5).map(([k]) => <td key={k} className="py-2 pr-4 text-white/70">{(d[k] as number | null) ?? "-"}</td>)}</tr>)}</tbody></table></div></Panel>}
    </>
  );
}
