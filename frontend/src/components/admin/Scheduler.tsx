"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addDays, format, startOfWeek } from "date-fns";
import { ChevronLeft, ChevronRight, Plus, Wand2 } from "lucide-react";
import { api, asPaged, Row } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import { RESOURCES } from "@/lib/admin/resources";
import { cn } from "@/lib/admin/util";
import { useMedia } from "@/lib/admin/hooks";
import { Badge, Button, Field, Input, Modal, PageHeader, Skeleton, Toggle, useToast } from "./ui";
import { Forbidden } from "./Shell";
import { ResourceForm } from "./ResourcePage";
import { RelationSelect } from "./fields";

const ymd = (d: Date) => format(d, "yyyy-MM-dd");
type Week = { items: Row[]; source: "admin" | "public" };

/**
 * Loads one week of sessions. Preferred: GET /admin/class-sessions?from&to&branch_id&trainer_id (includes cancelled).
 * If the backend ignores the date filters (results outside the week and truncated) we fall back to the public schedule
 * (which hides cancelled sessions). Filters are always re-applied client-side so an older backend still renders correctly.
 */
async function loadWeek(start: Date, branch: string, trainer: string): Promise<Week> {
  const from = ymd(start), to = ymd(addDays(start, 6));
  const lo = start.getTime(), hi = addDays(start, 7).getTime();
  const inWeek = (s: Row) => { const t = new Date(s.starts_at).getTime(); return t >= lo && t < hi; };
  const narrow = (items: Row[]) => items.filter((s) => inWeek(s) && (!branch || !s.branch_id || s.branch_id === branch) && (!trainer || s.trainer_id === trainer))
    .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)));
  try {
    const p = asPaged(await api.get("/admin/class-sessions", { from, to, branch_id: branch, trainer_id: trainer, page_size: 200, sort: "starts_at" }));
    const allInWeek = p.items.every(inWeek);
    if (allInWeek || p.total <= p.items.length) return { items: narrow(p.items), source: "admin" };
  } catch { /* fall through to the public schedule */ }
  const pub = asPaged(await api.get("/public/classes/schedule", { from, to, branch }));
  return { items: narrow(pub.items), source: "public" };
}

function useNames(resource: "branches" | "trainers") {
  const q = useQuery({ queryKey: ["rel-all", resource], staleTime: 60_000, queryFn: async () => asPaged(await api.get(`/admin/${resource}`, { page_size: 200 })).items });
  return Object.fromEntries((q.data ?? []).map((r) => [r.id, String(r.name ?? r.title ?? "")])) as Record<string, string>;
}

export function SchedulerPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [week, setWeek] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [branch, setBranch] = useState("");
  const [trainer, setTrainer] = useState("");
  const [showCancelled, setShowCancelled] = useState(true);
  const [edit, setEdit] = useState<{ id?: string; initial?: Row } | null>(null);
  const [gen, setGen] = useState(false);
  const [genForm, setGenForm] = useState({ days: 14, branch_id: "" });
  const phone = useMedia("(max-width: 767px)");
  const list = useQuery({ queryKey: ["class-sessions", "week", ymd(week), branch, trainer], queryFn: () => loadWeek(week, branch, trainer), enabled: can("classes:read") });
  const branchNames = useNames("branches");
  const trainerNames = useNames("trainers");
  const generate = useMutation({
    mutationFn: () => api.post("/admin/class-sessions/generate", { days: Number(genForm.days), start: format(new Date(), "yyyy-MM-dd"), branch_id: genForm.branch_id || undefined }),
    onSuccess: (r) => { toast.ok(`Sessions generated${r?.created != null ? ` (${r.created} new)` : ""}`); setGen(false); void qc.invalidateQueries({ queryKey: ["class-sessions"] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  if (!can("classes:read")) return <Forbidden required="classes:read" />;
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const all = list.data?.items ?? [];
  const items = showCancelled ? all : all.filter((s) => s.status !== "cancelled");
  const cancelledCount = all.filter((s) => s.status === "cancelled").length;
  const todayKey = ymd(new Date());
  const newOn = (d: Date) => setEdit({ initial: { starts_at: new Date(ymd(d) + "T07:00").toISOString(), ends_at: new Date(ymd(d) + "T08:00").toISOString(), branch_id: branch || undefined, trainer_id: trainer || undefined } });
  const sessionButton = (s: Row) => {
    const cancelled = s.status === "cancelled";
    const trainerName = s.trainer_name ?? (s.trainer_id ? trainerNames[s.trainer_id] : "") ?? "";
    const branchName = s.branch_name ?? (s.branch_id ? branchNames[s.branch_id] : "") ?? "";
    const title = s.title ?? s.template?.title ?? s.program_title ?? s.program?.title ?? "Class";
    return (
      <button type="button" disabled={!can("classes:update")} onClick={() => setEdit({ id: s.id })} aria-label={`${title}, ${format(new Date(s.starts_at), "h:mm a")}${cancelled ? ", cancelled" : ""}. ${can("classes:update") ? "Edit" : ""}`}
        className={cn("a-card block w-full p-2.5 text-left disabled:cursor-default", cancelled && "border-dashed opacity-70")}>
        <p className="a-accent text-[11px] font-bold">{format(new Date(s.starts_at), "h:mm a")} - {format(new Date(s.ends_at), "h:mm a")}</p>
        <p className={cn("font-semibold leading-tight", cancelled && "line-through")}>{title}</p>
        <p className="a-muted text-[11.5px]">{trainerName || "No trainer"}{!branch && branchName ? ` - ${branchName}` : ""}{s.room ? ` - ${s.room}` : ""}</p>
        <div className="mt-1 flex items-center justify-between"><span className="text-[11px]">{s.booked_count ?? 0}/{s.capacity ?? "-"} booked</span>{s.status && s.status !== "scheduled" && <Badge>{s.status}</Badge>}</div>
      </button>
    );
  };
  return (
    <div>
      <PageHeader title="Class scheduler" sub={`${format(week, "d MMM")} - ${format(addDays(week, 6), "d MMM yyyy")} - ${items.length} sessions${cancelledCount ? `, ${cancelledCount} cancelled` : ""}`} actions={<>
        <Button size="sm" onClick={() => setWeek(addDays(week, -7))} aria-label="Previous week"><ChevronLeft size={14} /></Button>
        <Button size="sm" onClick={() => setWeek(startOfWeek(new Date(), { weekStartsOn: 1 }))}>Today</Button>
        <Button size="sm" onClick={() => setWeek(addDays(week, 7))} aria-label="Next week"><ChevronRight size={14} /></Button>
        {can("classes:create") && <><Button onClick={() => setGen(true)}><Wand2 size={14} />Generate</Button><Button variant="primary" onClick={() => setEdit({ initial: { branch_id: branch || undefined, trainer_id: trainer || undefined } })}><Plus size={14} />Session</Button></>}
      </>} />
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-52"><span className="a-label" id="sch-branch">Branch</span><div role="group" aria-labelledby="sch-branch"><RelationSelect resource="branches" labelKey="name" value={branch} onChange={setBranch} /></div></div>
        <div className="w-full sm:w-52"><span className="a-label" id="sch-trainer">Trainer</span><div role="group" aria-labelledby="sch-trainer"><RelationSelect resource="trainers" labelKey="name" value={trainer} onChange={setTrainer} /></div></div>
        <div className="pb-1.5"><Toggle checked={showCancelled} onChange={setShowCancelled} label="Show cancelled" /></div>
        {list.data?.source === "public" && <p className="a-muted pb-1.5 text-[12px]" role="note">Showing the public schedule (cancelled sessions and trainer filter unavailable on this server).</p>}
      </div>
      {list.error ? <div className="a-card p-6 text-center text-red-500" role="alert">{(list.error as Error).message}<div><Button className="mt-2" onClick={() => list.refetch()}>Retry</Button></div></div> : (
        phone ? (
          <div data-view="agenda" className="space-y-3">
            {days.map((d) => {
              const key = ymd(d);
              const ds = items.filter((x) => ymd(new Date(x.starts_at)) === key);
              return (
                <section key={key} aria-label={format(d, "EEEE d MMMM")} className={cn("a-panel2 a-line rounded-xl p-2.5", key === todayKey && "ring-1 ring-[var(--accent)]")}>
                  <div className="mb-2 flex items-center justify-between gap-2 px-1"><h2 className="font-semibold">{format(d, "EEEE, d MMM")}{key === todayKey && <span className="a-badge warn ml-2">Today</span>}</h2>{can("classes:create") && <button type="button" aria-label={`Add session on ${format(d, "EEEE d MMMM")}`} className="a-btn a-btn-ghost a-btn-sm" onClick={() => newOn(d)}><Plus size={16} /></button>}</div>
                  <ul className="space-y-2">
                    {list.isLoading && <li><Skeleton className="h-14" /></li>}
                    {ds.map((x) => <li key={x.id}>{sessionButton(x)}</li>)}
                    {!list.isLoading && !ds.length && <li className="a-muted py-2 text-center text-[12px]">No classes</li>}
                  </ul>
                </section>);
            })}
          </div>
        ) : (
        <div data-view="week" className="a-scroll a-hscroll on-bg"><div className="grid min-w-[900px] grid-cols-7 gap-2">
          {days.map((d) => {
            const key = ymd(d);
            const ds = items.filter((s) => ymd(new Date(s.starts_at)) === key);
            return (
              <section key={key} aria-label={format(d, "EEEE d MMMM")} className={cn("a-panel2 a-line min-h-[320px] rounded-xl p-2", key === todayKey && "ring-1 ring-[var(--accent)]")}>
                <div className="mb-2 flex items-center justify-between px-1"><h2 className="font-semibold">{format(d, "EEE d")}</h2>{can("classes:create") && <button type="button" aria-label={`Add session on ${format(d, "EEEE d MMMM")}`} className="a-btn a-btn-ghost a-btn-sm !px-1.5" onClick={() => newOn(d)}><Plus size={14} /></button>}</div>
                <ul className="space-y-1.5">
                  {list.isLoading && <li><Skeleton className="h-14" /></li>}
                  {ds.map((s) => {
                    return <li key={s.id}>{sessionButton(s)}</li>;
                  })}
                  {!list.isLoading && !ds.length && <li className="a-muted py-4 text-center text-[12px]">No classes</li>}
                </ul>
              </section>);
          })}
        </div></div>))}
      {edit && <ResourceForm cfg={RESOURCES["class-sessions"]} id={edit.id} initial={edit.initial} onClose={() => setEdit(null)} onDone={() => { setEdit(null); void qc.invalidateQueries({ queryKey: ["class-sessions"] }); }} />}
      <Modal open={gen} onClose={() => setGen(false)} title="Generate sessions from templates" footer={<><Button onClick={() => setGen(false)}>Cancel</Button><Button variant="primary" loading={generate.isPending} onClick={() => generate.mutate()}><Wand2 size={14} />Generate</Button></>}>
        <p className="a-muted mb-3">Creates upcoming class sessions from active weekly templates. Existing sessions are not duplicated.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Days ahead"><Input type="number" min={1} max={90} value={genForm.days} onChange={(e) => setGenForm({ ...genForm, days: Number(e.target.value) })} /></Field>
          <Field label="Branch (optional)"><RelationSelect resource="branches" labelKey="name" value={genForm.branch_id} onChange={(v) => setGenForm({ ...genForm, branch_id: v })} /></Field>
        </div>
      </Modal>
    </div>
  );
}
