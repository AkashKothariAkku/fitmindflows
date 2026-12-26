"use client";
import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CalendarClock, CheckCircle2, Dumbbell, MessageCircle, Phone, Plus, RefreshCw, UserCheck } from "lucide-react";
import { api, asPaged, Row } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import { asArr, fdate, fdt, inr, waLink } from "@/lib/admin/util";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Skeleton, Tabs, Textarea, useToast } from "./ui";
import { RelationSelect } from "./fields";
import { Forbidden } from "./Shell";
import { OwnerAnalyticsTab, PosTab, TemplatesTab } from "./CrmPhase2Tabs";

export function CrmHub() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState("renewals");
  const [inactiveDays, setInactiveDays] = useState(14);
  const [ptOpen, setPtOpen] = useState(false);
  const [reviewItem, setReviewItem] = useState<Row | null>(null);
  const [feedback, setFeedback] = useState("");
  const [macros, setMacros] = useState("");
  const [ptForm, setPtForm] = useState<Row>({ user_id: "", trainer_id: "", title: "12-Session Hypertrophy PT", sessions_total: "12", price: "12000", notes: "" });

  const ov = useQuery({
    queryKey: ["crm-overview", inactiveDays],
    queryFn: () => api.get("/admin/crm/overview", { inactive_days: inactiveDays }),
    enabled: can("crm:read"),
  });
  const pts = useQuery({
    queryKey: ["pt-packages"],
    queryFn: () => api.get("/admin/pt-packages", { status: "active" }),
    enabled: can("pt_packages:read"),
  });

  const refreshAll = () => {
    void qc.invalidateQueries({ queryKey: ["crm-overview"] });
    void qc.invalidateQueries({ queryKey: ["pt-packages"] });
  };

  const useSession = useMutation({
    mutationFn: (id: string) => api.post(`/admin/pt-packages/${id}/use-session`, {}),
    onSuccess: (r) => { toast.ok(`Session logged (${r.sessions_used}/${r.sessions_total})`); refreshAll(); },
    onError: (e: Error) => toast.err(e.message),
  });

  const createPt = useMutation({
    mutationFn: () => api.post("/admin/pt-packages", {
      user_id: ptForm.user_id,
      trainer_id: ptForm.trainer_id || undefined,
      title: ptForm.title,
      sessions_total: Number(ptForm.sessions_total || 12),
      price: Number(ptForm.price || 0),
      notes: ptForm.notes || undefined,
    }),
    onSuccess: () => { toast.ok("PT package created"); setPtOpen(false); refreshAll(); },
    onError: (e: Error) => toast.err(e.message),
  });

  const submitReview = useMutation({
    mutationFn: () => api.patch(`/admin/coach-checkins/${reviewItem?.id}`, { coach_feedback: feedback, macro_adjustments: macros, status: "reviewed" }),
    onSuccess: () => { toast.ok("Check-in reviewed"); setReviewItem(null); setFeedback(""); setMacros(""); refreshAll(); },
    onError: (e: Error) => toast.err(e.message),
  });

  if (!can("crm:read")) return <Forbidden required="crm:read" />;

  const d = ov.data ?? {};
  const k = (d.kpis ?? {}) as Row;
  const renewals = asArr(d.renewals);
  const atRisk = asArr(d.at_risk);
  const followups = asArr(d.followups);
  const checkins = asArr(d.pending_checkins);
  const ptItems = asArr(pts.data?.items);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Customer CRM"
        sub="Renewals, churn radar, daily follow-ups, PT packages & physique check-ins."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button onClick={refreshAll}><RefreshCw size={14} />Refresh</Button>
            {can("pt_packages:create") && <Button variant="primary" onClick={() => setPtOpen(true)}><Plus size={14} />New PT package</Button>}
          </div>
        }
      />

      {ov.isLoading ? <Skeleton className="h-24" /> : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {[
            ["Active members", k.active_members ?? 0, "info"],
            ["Expiring (7d)", k.expiring_7d ?? 0, (k.expiring_7d ?? 0) > 0 ? "warn" : "ok"],
            ["Expired (30d)", k.expired_30d ?? 0, (k.expired_30d ?? 0) > 0 ? "bad" : "ok"],
            [`At-risk (${inactiveDays}d+)`, k.at_risk_count ?? 0, (k.at_risk_count ?? 0) > 0 ? "warn" : "ok"],
            ["Follow-ups due", k.followups_due ?? 0, (k.overdue_followups ?? 0) > 0 ? "bad" : "info"],
            ["Active PT", k.active_pt_packages ?? 0, "info"],
            ["Pending check-ins", k.pending_checkins ?? 0, (k.pending_checkins ?? 0) > 0 ? "warn" : "ok"],
          ].map(([label, val, tone]) => (
            <Card key={String(label)} className="p-3">
              <p className="a-muted text-[11px] font-semibold uppercase">{String(label)}</p>
              <div className="mt-1 flex items-center justify-between">
                <span className="font-display text-2xl font-bold">{String(val)}</span>
                <Badge tone={tone as "ok" | "warn" | "bad" | "info"}>{String(tone === "bad" ? "action" : tone === "warn" ? "watch" : "ok")}</Badge>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "renewals", label: `Renewals (${renewals.length})` },
          { id: "churn", label: `Churn Radar (${atRisk.length})` },
          { id: "followups", label: `Follow-ups (${followups.length})` },
          { id: "pt", label: `PT & Check-ins (${ptItems.length + checkins.length})` },
          { id: "pos", label: "POS & Supplements" },
          { id: "templates", label: "Templates" },
          { id: "analytics", label: "Owner Analytics" },
        ]}
      />

      {tab === "renewals" && (
        <Card>
          <div className="a-hscroll" tabIndex={0} role="region" aria-label="Renewals">
            <table className="a-table">
              <thead><tr><th>Member</th><th>Plan</th><th>Status</th><th>End date</th><th>Days</th><th>Actions</th></tr></thead>
              <tbody>
                {renewals.map((r) => (
                  <tr key={r.subscription_id}>
                    <td><Link href={`/admin/members/${r.user_id}`} className="font-semibold hover:underline">{r.full_name}</Link><p className="a-muted text-[12px]">{r.phone ?? r.email}</p></td>
                    <td>{r.plan_name}</td>
                    <td><Badge tone={r.status === "active" ? "warn" : "bad"}>{r.status}</Badge></td>
                    <td>{fdate(r.end_date)}</td>
                    <td><Badge tone={r.days_left < 0 ? "bad" : "warn"}>{r.days_left < 0 ? `${-r.days_left}d ago` : `${r.days_left}d left`}</Badge></td>
                    <td>
                      <div className="flex flex-wrap gap-1.5">
                        {r.phone && <a className="a-btn a-btn-sm" href={waLink(r.phone, `Hi ${r.full_name}, your FitMindFlows ${r.plan_name} membership ${r.days_left < 0 ? "expired" : `expires on ${fdate(r.end_date)}`}. Reply to renew!`)} target="_blank" rel="noreferrer"><MessageCircle size={13} />Remind</a>}
                        {r.phone && <a className="a-btn a-btn-sm" href={`tel:${r.phone}`}><Phone size={13} />Call</a>}
                        <Link href={`/admin/members/${r.user_id}`} className="a-btn a-btn-sm a-btn-primary">360</Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!renewals.length && <EmptyState title="No upcoming or recent expirations" />}
        </Card>
      )}

      {tab === "churn" && (
        <Card>
          <div className="a-bb flex items-center justify-between gap-2 p-3">
            <span className="flex items-center gap-1.5 text-sm font-medium"><AlertTriangle size={15} className="text-amber-500" />Active members with no check-in in:</span>
            <Select className="!w-auto" value={String(inactiveDays)} options={[{ value: "7", label: "7+ days" }, { value: "14", label: "14+ days" }, { value: "30", label: "30+ days" }]} onChange={(e) => setInactiveDays(Number(e.target.value))} />
          </div>
          <div className="a-hscroll" tabIndex={0} role="region" aria-label="At-risk members">
            <table className="a-table">
              <thead><tr><th>Member</th><th>Plan</th><th>Last visit</th><th>Inactive</th><th>Actions</th></tr></thead>
              <tbody>
                {atRisk.map((r) => (
                  <tr key={r.user_id}>
                    <td><Link href={`/admin/members/${r.user_id}`} className="font-semibold hover:underline">{r.full_name}</Link><p className="a-muted text-[12px]">{r.phone ?? r.email}</p></td>
                    <td>{r.plan_name}</td>
                    <td>{r.last_visit ? fdt(r.last_visit) : "Never"}</td>
                    <td><Badge tone="warn">{r.days_since_visit != null ? `${r.days_since_visit}d` : "No visits"}</Badge></td>
                    <td>
                      <div className="flex flex-wrap gap-1.5">
                        {r.phone && <a className="a-btn a-btn-sm" href={waLink(r.phone, `Hey ${r.full_name}! We missed you at FitMindFlows. Everything good with your training?`)} target="_blank" rel="noreferrer"><MessageCircle size={13} />Check in</a>}
                        <Link href={`/admin/members/${r.user_id}`} className="a-btn a-btn-sm">360</Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!atRisk.length && <EmptyState title="All active members visited recently" />}
        </Card>
      )}

      {tab === "followups" && (
        <Card>
          <div className="a-hscroll" tabIndex={0} role="region" aria-label="Lead follow-ups">
            <table className="a-table">
              <thead><tr><th>Lead</th><th>Status</th><th>Follow-up at</th><th>Actions</th></tr></thead>
              <tbody>
                {followups.map((l) => (
                  <tr key={l.id}>
                    <td><p className="font-semibold">{l.name}</p><p className="a-muted text-[12px]">{l.phone ?? l.email}</p></td>
                    <td><Badge>{l.status}</Badge></td>
                    <td><span className="flex items-center gap-1"><CalendarClock size={13} />{fdt(l.follow_up_at)} {l.overdue && <Badge tone="bad">Overdue</Badge>}</span></td>
                    <td>
                      <div className="flex flex-wrap gap-1.5">
                        {l.phone && <a className="a-btn a-btn-sm" href={`tel:${l.phone}`}><Phone size={13} />Call</a>}
                        {l.phone && <a className="a-btn a-btn-sm" href={waLink(l.phone, `Hi ${l.name}, following up from FitMindFlows!`)} target="_blank" rel="noreferrer"><MessageCircle size={13} />WhatsApp</a>}
                        <Link href="/admin/leads" className="a-btn a-btn-sm">Open Leads</Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!followups.length && <EmptyState title="No follow-ups due today" />}
        </Card>
      )}

      {tab === "pt" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <div className="a-bb flex items-center justify-between p-3"><h3 className="flex items-center gap-1.5 font-semibold"><Dumbbell size={15} />Active PT Packages</h3></div>
            <div className="a-hscroll"><table className="a-table"><thead><tr><th>Member</th><th>Package</th><th>Coach</th><th>Sessions</th><th>Action</th></tr></thead><tbody>
              {ptItems.map((p) => (
                <tr key={p.id}>
                  <td><Link href={`/admin/members/${p.user_id}`} className="font-semibold hover:underline">{p.member_name}</Link></td>
                  <td>{p.title}</td>
                  <td>{p.trainer_name ?? "-"}</td>
                  <td><Badge tone={p.sessions_left <= 2 ? "warn" : "ok"}>{p.sessions_left} left ({p.sessions_used}/{p.sessions_total})</Badge></td>
                  <td>{can("pt_packages:update") && <Button size="sm" loading={useSession.isPending} onClick={() => useSession.mutate(p.id)}><CheckCircle2 size={13} />Use 1</Button>}</td>
                </tr>
              ))}
            </tbody></table></div>
            {!ptItems.length && <EmptyState title="No active PT packages" />}
          </Card>

          <Card>
            <div className="a-bb flex items-center justify-between p-3"><h3 className="flex items-center gap-1.5 font-semibold"><UserCheck size={15} />Pending Coach Check-ins</h3></div>
            <div className="a-hscroll"><table className="a-table"><thead><tr><th>Member</th><th>Date</th><th>Weight</th><th>Adherence</th><th>Action</th></tr></thead><tbody>
              {checkins.map((c) => (
                <tr key={c.id}>
                  <td><Link href={`/admin/members/${c.user_id}`} className="font-semibold hover:underline">{c.member_name}</Link></td>
                  <td>{fdate(c.checkin_date)}</td>
                  <td>{c.weight_kg ? `${c.weight_kg} kg` : "-"}</td>
                  <td>Diet {c.adherence_diet ?? "-"}/10 · Gym {c.adherence_training ?? "-"}/10</td>
                  <td><Button size="sm" variant="primary" onClick={() => setReviewItem(c)}>Review</Button></td>
                </tr>
              ))}
            </tbody></table></div>
            {!checkins.length && <EmptyState title="No pending check-ins" />}
          </Card>
        </div>
      )}

      {tab === "pos" && <PosTab />}
      {tab === "templates" && <TemplatesTab />}
      {tab === "analytics" && <OwnerAnalyticsTab />}

      <Modal open={ptOpen} onClose={() => setPtOpen(false)} title="New PT Package" footer={<><Button onClick={() => setPtOpen(false)}>Cancel</Button><Button variant="primary" disabled={!ptForm.user_id || !ptForm.title} loading={createPt.isPending} onClick={() => createPt.mutate()}>Create</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Member" required className="sm:col-span-2"><RelationSelect resource="members" labelKey="full_name" value={ptForm.user_id} onChange={(v) => setPtForm((s) => ({ ...s, user_id: v }))} /></Field>
          <Field label="Coach / Trainer"><RelationSelect resource="trainers" labelKey="name" value={ptForm.trainer_id} onChange={(v) => setPtForm((s) => ({ ...s, trainer_id: v }))} /></Field>
          <Field label="Package title" required><Input value={ptForm.title} onChange={(e) => setPtForm((s) => ({ ...s, title: e.target.value }))} /></Field>
          <Field label="Total sessions"><Input type="number" value={ptForm.sessions_total} onChange={(e) => setPtForm((s) => ({ ...s, sessions_total: e.target.value }))} /></Field>
          <Field label="Price (₹)"><Input type="number" value={ptForm.price} onChange={(e) => setPtForm((s) => ({ ...s, price: e.target.value }))} /></Field>
          <Field label="Notes" className="sm:col-span-2"><Textarea rows={2} value={ptForm.notes} onChange={(e) => setPtForm((s) => ({ ...s, notes: e.target.value }))} /></Field>
        </div>
      </Modal>

      <Modal open={!!reviewItem} onClose={() => setReviewItem(null)} title={`Review Check-in: ${reviewItem?.member_name ?? ""}`} footer={<><Button onClick={() => setReviewItem(null)}>Cancel</Button><Button variant="primary" loading={submitReview.isPending} onClick={() => submitReview.mutate()}>Submit Review</Button></>}>
        <div className="space-y-3">
          {reviewItem?.client_notes && <div className="a-panel2 rounded-lg p-3 text-sm"><p className="a-muted text-[11px] font-semibold uppercase">Client Notes</p><p>{reviewItem.client_notes}</p></div>}
          <Field label="Coach Feedback"><Textarea rows={3} value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="Form cues, conditioning notes, encouragement..." /></Field>
          <Field label="Macro / Training Adjustments"><Textarea rows={2} value={macros} onChange={(e) => setMacros(e.target.value)} placeholder="e.g. -25g carbs on rest days, +10m LISS" /></Field>
        </div>
      </Modal>
    </div>
  );
}
