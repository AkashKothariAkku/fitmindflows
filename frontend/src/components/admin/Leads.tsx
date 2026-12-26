"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, LayoutGrid, List, MessageCircle, Phone, Mail, Search, Send, Download } from "lucide-react";
import { api, ApiError, asPaged, downloadCsv, Row } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import { LEAD_STATUSES, LEAD_TYPES } from "@/lib/admin/resources";
import { ago, cn, fdt, fromLocalInput, humanize, toLocalInput, waLink } from "@/lib/admin/util";
import { Badge, Button, Card, Drawer, Field, Input, PageHeader, Select, Skeleton, Textarea, useToast, EmptyState } from "./ui";
import { RelationSelect } from "./fields";
import { DataTable, Pagination } from "./DataTable";
import { Forbidden } from "./Shell";

const COLORS: Record<string, string> = { new: "#3b82f6", contacted: "#f99c00", trial_booked: "#a855f7", converted: "#16a34a", lost: "#dc2626" };

function LeadDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useAuth();
  const canEdit = can("leads:update");
  const q = useQuery({ queryKey: ["leads", "one", id], queryFn: () => api.get(`/admin/leads/${id}`) });
  const [note, setNote] = useState("");
  const done = () => { void qc.invalidateQueries({ queryKey: ["leads"] }); };
  const patch = useMutation({ mutationFn: (b: Row) => api.patch(`/admin/leads/${id}`, b), onSuccess: () => { toast.ok("Lead updated"); done(); }, onError: (e: Error) => toast.err(e.message) });
  const addNote = useMutation({
    mutationFn: async () => {
      const text = note.trim();
      try { return await api.post(`/admin/leads/${id}/notes`, { text, note: text }); }
      catch (e) { if (e instanceof ApiError && [404, 405].includes(e.status)) { const cur = (q.data?.notes ?? []) as unknown[]; return api.patch(`/admin/leads/${id}`, { notes: [...cur, { text, at: new Date().toISOString() }] }); } throw e; }
    },
    onSuccess: () => { setNote(""); toast.ok("Note added"); done(); },
    onError: (e: Error) => toast.err(e.message),
  });
  const l = q.data;
  const phone = String(l?.phone ?? "");
  const notes = (l?.notes ?? []) as (string | Row)[];
  return (
    <Drawer open onClose={onClose} title={l?.name ?? "Lead"} sub={l ? `${humanize(l.type ?? "")} - ${ago(l.created_at)}` : undefined}>
      {!l ? <Skeleton className="h-40" /> : (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            {phone && <a className="a-btn a-btn-primary" href={`tel:${phone}`}><Phone size={14} />Call</a>}
            {phone && <a className="a-btn" href={waLink(phone, `Hi ${l.name}, this is FitMindFlows. Thanks for your interest!`)} target="_blank" rel="noreferrer"><MessageCircle size={14} />WhatsApp</a>}
            {l.email && <a className="a-btn" href={`mailto:${l.email}`}><Mail size={14} />Email</a>}
          </div>
          <dl className="grid grid-cols-2 gap-3 text-[13px]">
            <div><dt className="a-muted text-[11px] font-semibold uppercase">Phone</dt><dd>{phone || "-"}</dd></div>
            <div><dt className="a-muted text-[11px] font-semibold uppercase">Email</dt><dd className="break-all">{l.email || "-"}</dd></div>
            <div><dt className="a-muted text-[11px] font-semibold uppercase">Branch</dt><dd>{l.branch_name ?? "-"}</dd></div>
            <div><dt className="a-muted text-[11px] font-semibold uppercase">Program / plan</dt><dd>{l.program_name ?? l.program?.title ?? "-"}</dd></div>
            {l.source && typeof l.source === "object" && <div className="col-span-2"><dt className="a-muted text-[11px] font-semibold uppercase">Source</dt><dd>{Object.entries(l.source as Row).map(([k, v]) => <Badge key={k}>{`${k}: ${v}`}</Badge>)}</dd></div>}
            {l.message && <div className="col-span-2"><dt className="a-muted text-[11px] font-semibold uppercase">Message</dt><dd className="a-panel2 rounded-lg p-2.5">{l.message}</dd></div>}
          </dl>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Status"><Select disabled={!canEdit} value={l.status} options={LEAD_STATUSES} onChange={(e) => patch.mutate({ status: e.target.value })} /></Field>
            <Field label="Follow-up"><input type="datetime-local" disabled={!canEdit} className="a-input" value={toLocalInput(l.follow_up_at)} onChange={(e) => patch.mutate({ follow_up_at: fromLocalInput(e.target.value) })} /></Field>
            <Field label="Assigned to" className="sm:col-span-2">{canEdit ? <RelationSelect resource="users" labelKey="full_name" value={l.assigned_to} onChange={(v) => patch.mutate({ assigned_to: v || null })} /> : <p>{l.assigned_to_name ?? "-"}</p>}</Field>
          </div>
          <div>
            <h3 className="mb-2 font-semibold">Notes</h3>
            <div className="mb-2 space-y-2">
              {notes.length === 0 && <p className="a-muted">No notes yet.</p>}
              {notes.map((n, i) => <div key={i} className="a-panel2 rounded-lg p-2.5"><p>{typeof n === "string" ? n : n.text ?? n.note}</p>{typeof n === "object" && <p className="a-muted mt-1 text-[11px]">{n.by_name ?? n.user?.full_name ?? n.by ?? ""} {n.at || n.created_at ? fdt(n.at ?? n.created_at) : ""}</p>}</div>)}
            </div>
            {canEdit && <div className="flex gap-2"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note (call outcome, preferences...)" /><Button variant="primary" aria-label="Add note" disabled={!note.trim()} loading={addNote.isPending} onClick={() => addNote.mutate()}><Send size={14} /></Button></div>}
          </div>
        </div>)}
    </Drawer>
  );
}

export function LeadsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [view, setView] = useState<"kanban" | "list">("kanban");
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const kanban = view === "kanban";
  const params = kanban ? { page: 1, page_size: 200, q, type } : { page, page_size: 20, q, type, status, sort: "-created_at" };
  const list = useQuery({ queryKey: ["leads", "list", view, params], queryFn: async () => asPaged(await api.get("/admin/leads", params)), enabled: can("leads:read") });
  const move = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.patch(`/admin/leads/${id}`, { status }),
    onMutate: async ({ id, status }) => { await qc.cancelQueries({ queryKey: ["leads", "list"] }); qc.setQueryData(["leads", "list", view, params], (o: ReturnType<typeof asPaged> | undefined) => o && { ...o, items: o.items.map((x) => (x.id === id ? { ...x, status } : x)) }); },
    onSettled: () => void qc.invalidateQueries({ queryKey: ["leads"] }),
    onError: (e: Error) => toast.err(e.message),
  });
  if (!can("leads:read")) return <Forbidden required="leads:read" />;
  const items = list.data?.items ?? [];
  return (
    <div>
      <PageHeader title="Leads CRM" sub={list.data ? `${list.data.total} leads` : undefined} actions={<>
        <div className="a-line inline-flex overflow-hidden rounded-lg">
          <button className={cn("a-btn !rounded-none !border-0", kanban && "a-btn-primary")} onClick={() => setView("kanban")}><LayoutGrid size={14} />Kanban</button>
          <button className={cn("a-btn !rounded-none !border-0", !kanban && "a-btn-primary")} onClick={() => setView("list")}><List size={14} />List</button>
        </div>
        <Button onClick={() => downloadCsv("/admin/export/leads.csv", { q, type, status }, "leads.csv").catch((e) => toast.err(e.message))}><Download size={14} />CSV</Button>
      </>} />
      <div className="mb-3 flex flex-wrap gap-2">
        <div className="relative min-w-[200px] flex-1"><Search size={14} className="a-muted absolute left-2.5 top-2.5" /><Input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search name, phone, email..." className="!pl-8" aria-label="Search leads" /></div>
        <Select className="!w-auto" aria-label="Type" value={type} placeholder="All types" options={LEAD_TYPES} onChange={(e) => { setType(e.target.value); setPage(1); }} />
        {!kanban && <Select className="!w-auto" aria-label="Status" value={status} placeholder="All statuses" options={LEAD_STATUSES} onChange={(e) => { setStatus(e.target.value); setPage(1); }} />}
      </div>
      {list.error ? <Card className="p-6 text-center text-red-500">{(list.error as Error).message}</Card>
        : kanban ? (
          <div data-kanban className="a-scroll a-hscroll a-kanban on-bg flex gap-3 pb-3" role="region" aria-label="Lead pipeline, scroll sideways for more columns" tabIndex={0}>
            {LEAD_STATUSES.map((st) => {
              const col = items.filter((i) => i.status === st);
              return (
                <div key={st} className={cn("a-panel2 a-line flex w-[82vw] max-w-[300px] shrink-0 flex-col rounded-xl sm:max-h-[calc(100dvh-230px)] sm:w-[280px]", over === st && "ring-2 ring-[var(--accent)]")}
                  onDragOver={(e) => { e.preventDefault(); setOver(st); }} onDragLeave={() => setOver(null)} onDrop={() => { setOver(null); if (drag && can("leads:update")) { const it = items.find((x) => x.id === drag); if (it && it.status !== st) move.mutate({ id: drag, status: st }); } setDrag(null); }}>
                  <div className="flex items-center justify-between px-3 py-2.5"><span className="flex items-center gap-2 font-semibold"><span className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS[st] }} />{humanize(st)}</span><span className="a-badge">{col.length}</span></div>
                  <div className="a-scroll flex-1 space-y-2 overflow-y-auto px-2 pb-2">
                    {list.isLoading && <Skeleton className="h-20" />}
                    {col.map((l) => (
                      <div key={l.id} data-lead-card draggable={can("leads:update")} onDragStart={() => setDrag(l.id)} onDragEnd={() => { setDrag(null); setOver(null); }} onClick={() => setSel(l.id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setSel(l.id)}
                        className="a-card a-lead cursor-grab p-2.5 active:cursor-grabbing">
                        <div className="flex items-start justify-between gap-2"><p className="font-semibold">{l.name}</p><Badge>{l.type}</Badge></div>
                        <p className="a-muted mt-0.5 text-[12px]">{l.phone}</p>
                        {l.message && <p className="a-muted mt-1 line-clamp-2 text-[12px]">{l.message}</p>}
                        <div className="mt-2 flex items-center justify-between text-[11px]">
                          <span className="a-muted">{ago(l.created_at)}</span>
                          {l.follow_up_at && <span className={cn("flex items-center gap-1", new Date(l.follow_up_at) < new Date() ? "text-red-500" : "a-accent")}><CalendarClock size={11} />{fdt(l.follow_up_at)}</span>}
                        </div>
                        <div className="mt-2 flex gap-1.5" onClick={(e) => e.stopPropagation()}>
                          {l.phone && <a className="a-btn a-btn-sm" href={`tel:${l.phone}`} aria-label="Call"><Phone size={12} /></a>}
                          {l.phone && <a className="a-btn a-btn-sm" target="_blank" rel="noreferrer" href={waLink(l.phone)} aria-label="WhatsApp"><MessageCircle size={12} /></a>}
                        </div>
                        {can("leads:update") && <select aria-label={`Move ${l.name} to another stage`} className="a-input a-move mt-2 !py-1 text-[12px]" value={l.status} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}
                          onChange={(e) => { if (e.target.value !== l.status) move.mutate({ id: l.id, status: e.target.value }); }}>{LEAD_STATUSES.map((x) => <option key={x} value={x}>Move to: {humanize(x)}</option>)}</select>}
                      </div>))}
                    {!list.isLoading && !col.length && <p className="a-muted py-6 text-center text-[12px]">Drop leads here</p>}
                  </div>
                </div>);
            })}
          </div>)
          : <Card>
            <DataTable id="leads" rows={items} loading={list.isLoading} onRowClick={(r) => setSel(r.id)} empty={<EmptyState title="No leads match" />}
              columns={[{ key: "name", label: "Name" }, { key: "phone", label: "Phone" }, { key: "type", label: "Type", kind: "badge" }, { key: "status", label: "Status", kind: "badge" }, { key: "assigned_to_name", label: "Assigned" }, { key: "follow_up_at", label: "Follow-up", kind: "datetime" }, { key: "created_at", label: "Created", kind: "datetime" }]} />
            {list.data && <Pagination page={page} pageSize={20} total={list.data.total} onPage={setPage} />}
          </Card>}
      {sel && <LeadDrawer id={sel} onClose={() => setSel(null)} />}
    </div>
  );
}
