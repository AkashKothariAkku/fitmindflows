"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Clock, MapPin, User as UserIcon } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge, Skeleton } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { api, errMsg, hasSession, isApiError } from "@/lib/auth";
import { fmtDate, fmtTime } from "@/lib/format";
import { toList } from "@/lib/api";
import type { ClassSession } from "@/lib/types";

const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
/** Seven consecutive IST days starting at `start` (yyyy-mm-dd). Derived from a prop so the server HTML and first client render agree. */
const weekFrom = (start: string) => Array.from({ length: 7 }, (_, i) => new Date(new Date(`${start}T12:00:00+05:30`).getTime() + i * 864e5));

/**
 * Progressive enhancement: with `initial` + `startDate` (server-fetched week for `initialBranch`) the schedule is already in the HTML;
 * this component then only adds filters, day switching, live spot counts and booking.
 */
export function ClassSchedule({ branches, programs, initialBranch, initial, startDate }: {
  branches: { id: string; slug: string; name: string }[]; programs: { id: string; title: string }[]; initialBranch?: string; initial?: ClassSession[]; startDate?: string
}) {
  const [start, setStart] = useState(startDate ?? ymd(new Date()));
  const days = useMemo(() => weekFrom(start), [start]);
  const [day, setDay] = useState(start);
  const [branch, setBranch] = useState(initialBranch ?? branches[0]?.slug ?? "");
  const [program, setProgram] = useState("");
  const [sessions, setSessions] = useState<ClassSession[]>(initial ?? []);
  const [loading, setLoading] = useState(!initial);
  const seeded = useRef(!!initial);
  const [booking, setBooking] = useState<string | null>(null);
  const [booked, setBooked] = useState<Set<string>>(new Set());
  const { toast } = useToast();

  useEffect(() => {
    const b = new URLSearchParams(window.location.search).get("branch");
    if (b && b !== branch) { seeded.current = false; setBranch(b); }
    const today = ymd(new Date()); // cached HTML can be a day old around midnight
    if (today !== start) { seeded.current = false; setStart(today); setDay(today); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const q = new URLSearchParams({ from: days[0].toISOString().slice(0, 10), to: days[6].toISOString().slice(0, 10) });
      if (branch) q.set("branch", branch);
      setSessions(toList<ClassSession>(await api(`/public/classes/schedule?${q}`, { auth: false })));
    } catch { if (!silent) setSessions([]); } finally { setLoading(false); }
  }, [branch, days]);
  useEffect(() => {
    if (seeded.current) { seeded.current = false; void load(true); return; } // keep the server-rendered list, just refresh spot counts quietly
    void load();
  }, [load]);

  const list = sessions.filter((s) => ymd(new Date(s.starts_at)) === day && (!program || s.program_id === program || s.program?.title === program) && s.status !== "cancelled")
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));

  async function book(s: ClassSession) {
    if (!hasSession()) { window.location.href = `/login?next=${encodeURIComponent("/classes")}`; return; }
    setBooking(s.id);
    try {
      await api("/me/bookings", { body: { session_id: s.id } });
      setBooked((b) => new Set(b).add(s.id)); toast("Class booked. See you there!"); void load();
    } catch (e) {
      if (isApiError(e) && e.status === 403 && /membership|subscription/i.test(e.message)) toast("You need an active membership to book classes.", "error");
      else toast(errMsg(e), "error");
    } finally { setBooking(null); }
  }

  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold uppercase tracking-wider text-white/70">Branch
          <select value={branch} onChange={(e) => setBranch(e.target.value)} className="field mt-1.5 [&>option]:text-ink"><option value="">All branches</option>{branches.map((b) => <option key={b.id} value={b.slug}>{b.name}</option>)}</select></label>
        <label className="text-xs font-semibold uppercase tracking-wider text-white/70">Program
          <select value={program} onChange={(e) => setProgram(e.target.value)} className="field mt-1.5 [&>option]:text-ink"><option value="">All programs</option>{programs.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
      </div>
      <div className="no-scrollbar mt-6 flex gap-2 overflow-x-auto" role="tablist" aria-label="Day">
        {days.map((d, i) => { const k = ymd(d); const on = k === day; return (
          <button key={k} role="tab" aria-selected={on} onClick={() => setDay(k)} className={`flex min-w-[4.5rem] shrink-0 flex-col items-center rounded-2xl border px-4 py-3 transition ${on ? "border-brand bg-brand text-ink" : "border-white/15 text-white/80 hover:border-white/40"}`}>
            <span className="text-xs font-semibold uppercase">{i === 0 ? "Today" : fmtDate(d, { weekday: "short" })}</span><span className="font-display text-2xl font-bold">{fmtDate(d, { day: "numeric" })}</span><span className="text-xs opacity-70">{fmtDate(d, { month: "short" })}</span></button>); })}
      </div>
      <ul className="mt-6 space-y-3" aria-live="polite" aria-busy={loading}>
        {loading && [0, 1, 2].map((i) => <li key={i}><Skeleton className="h-24" /></li>)}
        {!loading && list.map((s) => {
          const full = s.booked_count >= s.capacity; const left = Math.max(0, s.capacity - s.booked_count); const isBooked = booked.has(s.id);
          return (
            <li key={s.id} className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-5 sm:flex-row sm:items-center">
              <div className="w-28 shrink-0"><p className="font-display text-xl font-bold text-white">{fmtTime(s.starts_at)}</p><p className="flex items-center gap-1 text-xs text-white/60"><Clock className="h-3 w-3" aria-hidden />until {fmtTime(s.ends_at)}</p></div>
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-lg font-bold text-white">{s.program?.slug ? <Link href={`/programs/${s.program.slug}`} className="-my-0.5 inline-block py-0.5 hover:text-brand">{s.title || s.program.title}</Link> : s.title || s.program?.title}</h3>
                <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-white/60">
                  {(s.trainer?.name || s.trainer_name) && <span className="flex items-center gap-1"><UserIcon className="h-3.5 w-3.5" aria-hidden />{s.trainer?.name || s.trainer_name}</span>}
                  {s.branch?.name && <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden />{s.branch.name}{s.room ? ` · ${s.room}` : ""}</span>}</p>
              </div>
              <div className="flex items-center gap-3 sm:flex-col sm:items-end">
                <Badge tone={full ? "danger" : left <= 3 ? "brand" : "success"}>{full ? "Full - waitlist" : `${left} spots left`}</Badge>
                <Button size="sm" variant={isBooked ? "outline" : "primary"} disabled={isBooked} loading={booking === s.id} onClick={() => book(s)}>{isBooked ? "Booked" : full ? "Join waitlist" : "Book class"}</Button>
              </div>
            </li>
          );
        })}
        {!loading && list.length === 0 && <li className="rounded-2xl border border-dashed border-white/15 p-10 text-center text-white/60">No classes scheduled for this day. Try another day or branch.</li>}
      </ul>
    </div>
  );
}
