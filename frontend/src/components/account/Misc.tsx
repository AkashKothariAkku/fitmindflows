"use client";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { Badge, EmptyState } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Form";
import { Modal } from "@/components/ui/Modal";
import { Tabs } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/Toast";
import { api, errMsg } from "@/lib/auth";
import { fmtDate, inr } from "@/lib/format";
import type { NotificationItem, Payment, PlanDay, User, WorkoutPlan } from "@/lib/types";
import { useMe } from "./Shell";
import { Loading, Muted, PageTitle, Panel, statusTone, useList } from "./kit";

/* ---------- payments & invoices ---------- */
export function PaymentsView() {
  const pays = useList<Payment>("/me/payments");
  const [inv, setInv] = useState<Record<string, any> | null>(null); const [busy, setBusy] = useState<string | null>(null); const { toast } = useToast();
  async function open(p: Payment) {
    setBusy(p.id);
    try { setInv({ ...(await api<Record<string, any>>(`/me/invoices/${p.id}`)), _p: p }); } catch (e) { toast(errMsg(e), "error"); } finally { setBusy(null); }
  }
  return (
    <>
      <PageTitle title="Payments" sub="Receipts and GST invoices." />
      {pays.isLoading ? <Loading /> : (pays.data ?? []).length === 0 ? <EmptyState title="No payments yet" /> : (
        <Panel><div className="overflow-x-auto"><table className="w-full min-w-[36rem] text-left text-sm"><thead className="text-white/60"><tr>{["Date", "Invoice", "Amount", "Status", ""].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-white/10">{pays.data!.map((p) => (
            <tr key={p.id}><td className="py-3 pr-4 text-white">{fmtDate(p.created_at)}</td><td className="py-3 pr-4 text-white/70">{p.invoice_no ?? "-"}</td><td className="py-3 pr-4 font-semibold text-white">{inr(p.amount)}</td>
              <td className="py-3 pr-4"><Badge tone={statusTone(p.status)} className="capitalize">{p.status}</Badge></td>
              <td className="py-3 text-right">{p.status === "paid" && <Button size="sm" variant="outline" loading={busy === p.id} onClick={() => open(p)}>Invoice</Button>}</td></tr>))}</tbody></table></div></Panel>
      )}
      <Modal open={!!inv} onClose={() => setInv(null)} title={`Invoice ${inv?.invoice_no ?? inv?._p?.invoice_no ?? ""}`}>
        {inv && (typeof inv.html === "string" ? <div className="rounded-lg bg-paper p-4 text-ink" dangerouslySetInnerHTML={{ __html: inv.html }} /> : (
          <dl className="space-y-2 text-sm">{Object.entries(inv).filter(([k, v]) => !k.startsWith("_") && (typeof v === "string" || typeof v === "number")).map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-b border-white/5 py-1.5"><dt className="capitalize text-white/60">{k.replace(/_/g, " ")}</dt><dd className="text-right text-white">{/amount|total|gst|tax/.test(k) && typeof v === "number" ? inr(v) : /date|_at/.test(k) ? fmtDate(String(v)) : String(v)}</dd></div>)}</dl>))}
        <Button size="sm" variant="outline" className="mt-4" onClick={() => window.print()}><Printer className="h-4 w-4" aria-hidden />Print</Button>
      </Modal>
    </>
  );
}

/* ---------- workout & diet plans ---------- */
function daysOf(p: WorkoutPlan): PlanDay[] {
  const d = p.days;
  if (Array.isArray(d)) return d as PlanDay[];
  if (d && typeof d === "object") return Object.entries(d).map(([k, v]) => (Array.isArray(v) ? { day: k, items: v } : { day: k, ...(v as object) }));
  return [];
}
function PlanList({ path, empty }: { path: string; empty: string }) {
  const q = useList<WorkoutPlan>(path);
  if (q.isLoading) return <Loading />;
  if (!q.data?.length) return <EmptyState title={empty} body="Your trainer will assign one soon." />;
  return (
    <div className="space-y-5">{q.data.map((p) => (
      <Panel key={p.id} title={p.title}>{p.description && <p className="mb-4 text-sm text-white/60">{p.description}</p>}
        <div className="grid gap-3 md:grid-cols-2">{daysOf(p).map((d, i) => (
          <div key={i} className="rounded-xl border border-white/10 p-4"><p className="font-display font-bold uppercase text-brand">{d.day ?? `Day ${i + 1}`}{d.title ? ` · ${d.title}` : ""}</p>
            <ul className="mt-2 space-y-1.5 text-sm text-white/80">{(d.items ?? []).map((it, j) => typeof it === "string" ? <li key={j}>{it}</li> : <li key={j}>{it.meal ? <b>{it.meal}: </b> : null}{it.name ?? it.food}{it.sets ? ` — ${it.sets}${it.reps ? ` x ${it.reps}` : ""}` : ""}{it.notes ? <span className="text-white/60"> ({it.notes})</span> : null}</li>)}</ul></div>))}</div>
      </Panel>))}</div>
  );
}
export function PlansView() {
  return (<><PageTitle title="Workout & diet" sub="Plans assigned by your trainer." />
    <Tabs ariaLabel="Plan type" tabs={[{ id: "w", label: "Workout plans", content: <PlanList path="/me/workout-plans" empty="No workout plan yet" /> }, { id: "d", label: "Diet plans", content: <PlanList path="/me/diet-plans" empty="No diet plan yet" /> }]} /></>);
}

/* ---------- profile ---------- */
export function ProfileView() {
  const me = useMe(); const qc = useQueryClient(); const { toast } = useToast();
  const u = me.data;
  const [f, setF] = useState<Partial<User> | null>(null);
  const v = { ...(u ?? {}), ...(f ?? {}) } as User;
  const save = useMutation({
    mutationFn: () => api<User>("/auth/me", { method: "PATCH", body: { full_name: v.full_name, phone: v.phone || undefined, dob: v.dob || undefined, gender: v.gender || undefined, address: v.address || undefined, emergency_contact: v.emergency_contact || undefined } }),
    onSuccess: (d) => { toast("Profile updated."); qc.setQueryData(["me"], d); setF(null); }, onError: (e) => toast(errMsg(e), "error"),
  });
  const [pw, setPw] = useState({ current: "", next: "" });
  const change = useMutation({
    mutationFn: () => api("/auth/change-password", { body: { current_password: pw.current, new_password: pw.next } }),
    onSuccess: () => { toast("Password changed."); setPw({ current: "", next: "" }); }, onError: (e) => toast(errMsg(e), "error"),
  });
  if (!u) return <Loading />;
  const set = (k: keyof User) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...(f ?? {}), [k]: e.target.value });
  return (
    <>
      <PageTitle title="Profile" sub={u.email} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Personal details"><form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="grid gap-4">
          <Input label="Full name" required value={v.full_name ?? ""} onChange={set("full_name")} />
          <Input label="Mobile" type="tel" value={v.phone ?? ""} onChange={set("phone")} />
          <div className="grid gap-4 sm:grid-cols-2"><Input label="Date of birth" type="date" value={v.dob?.slice(0, 10) ?? ""} onChange={set("dob")} />
            <Select label="Gender" value={v.gender ?? ""} onChange={set("gender")}><option value="">Prefer not to say</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option></Select></div>
          <Input label="Address" value={v.address ?? ""} onChange={set("address")} /><Input label="Emergency contact" value={v.emergency_contact ?? ""} onChange={set("emergency_contact")} hint="Name and phone number" />
          <Button type="submit" loading={save.isPending} disabled={!f}>Save changes</Button></form></Panel>
        <Panel title="Change password" className="h-fit"><form onSubmit={(e) => { e.preventDefault(); change.mutate(); }} className="grid gap-4">
          <Input label="Current password" type="password" autoComplete="current-password" required value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
          <Input label="New password" type="password" autoComplete="new-password" minLength={8} required value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
          <Button type="submit" variant="outline" loading={change.isPending}>Update password</Button></form></Panel>
      </div>
    </>
  );
}

/* ---------- notifications ---------- */
export function NotificationsView() {
  const q = useList<NotificationItem>("/me/notifications"); const qc = useQueryClient();
  const read = useMutation({ mutationFn: (id: string) => api(`/me/notifications/${id}/read`, { method: "POST" }), onSuccess: () => void qc.invalidateQueries({ queryKey: ["list", "/me/notifications"] }) });
  return (
    <>
      <PageTitle title="Notifications" />
      {q.isLoading ? <Loading /> : !q.data?.length ? <EmptyState title="Nothing here yet" body="Offers, reminders and updates from your gym will appear here." /> : (
        <ul className="space-y-3">{q.data.map((n) => (
          <li key={n.id} className={`rounded-2xl border p-4 ${n.is_read ? "border-white/10" : "border-brand/40 bg-brand/5"}`}>
            <div className="flex items-start justify-between gap-3"><div><p className="font-semibold text-white">{n.title}</p>{n.body && <p className="mt-1 text-sm text-white/70">{n.body}</p>}<Muted>{n.created_at ? fmtDate(n.created_at) : ""}</Muted></div>
              {!n.is_read && <Button size="sm" variant="ghost" onClick={() => read.mutate(n.id)}>Mark read</Button>}</div>
            {n.link && <a href={n.link} className="mt-1 inline-block rounded px-1 py-2 text-sm text-brand hover:underline">Open</a>}</li>))}</ul>)}
    </>
  );
}
