"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, MessageCircle, Phone, Plus, Search, ShoppingCart, XCircle, ScanLine, Download } from "lucide-react";
import { api, ApiError, asPaged, downloadCsv, Row } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import { fdate, fdt, inr, waLink, cn } from "@/lib/admin/util";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, Modal, PageHeader, Select, Skeleton, Tabs, Textarea, useToast } from "./ui";
import { DataTable, Pagination } from "./DataTable";
import { Forbidden } from "./Shell";
import { asArr, pick } from "@/lib/admin/util";
import { RelationSelect } from "./fields";
import { QrScannerButton, extractToken } from "./QrScanner";
import { CrmGoalTab, MeasurementsTab, PrsTab, PtAndCheckinsTab, TimelineTab } from "./MemberCrmTabs";

export function NewMemberModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const plans = useQuery({ queryKey: ["plans-all"], queryFn: async () => asPaged(await api.get("/admin/plans", { page_size: 100, is_active: "true" })).items, enabled: open });
  const [f, setF] = useState<Row>({ full_name: "", phone: "", email: "", branch_id: "", gender: "", dob: "", emergency_contact: "", address: "", plan_id: "", payment_method: "cash", start_date: new Date().toISOString().slice(0, 10), amount: "" });
  const set = (k: string, v: unknown) => setF((s) => ({ ...s, [k]: v }));
  const plan = plans.data?.find((p) => p.id === f.plan_id);
  const save = useMutation({
    mutationFn: () => api.post("/admin/members", {
      full_name: f.full_name,
      phone: f.phone || undefined,
      email: f.email || undefined,
      branch_id: f.branch_id || undefined,
      gender: f.gender || undefined,
      dob: f.dob || undefined,
      emergency_contact: f.emergency_contact || undefined,
      address: f.address || undefined,
      plan_id: f.plan_id || undefined,
      payment_method: f.plan_id ? f.payment_method : undefined,
      start_date: f.plan_id && f.start_date ? f.start_date : undefined,
      amount: f.plan_id && f.amount !== "" ? Number(f.amount) : undefined,
    }),
    onSuccess: (r) => {
      toast.ok(r?.invoice_no ? `Member created & plan activated (${r.invoice_no})` : "Member created");
      void qc.invalidateQueries({ queryKey: ["members"] });
      onClose();
    },
    onError: (e: Error) => toast.err(e.message),
  });
  return (
    <Modal open={open} onClose={onClose} title="New Member" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!f.full_name || (!f.phone && !f.email)} loading={save.isPending} onClick={() => save.mutate()}><Plus size={14} />Create Member</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Full name" required><Input value={f.full_name} onChange={(e) => set("full_name", e.target.value)} /></Field>
        <Field label="Phone"><Input value={f.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+91..." /></Field>
        <Field label="Email"><Input type="email" value={f.email} onChange={(e) => set("email", e.target.value)} /></Field>
        <Field label="Branch"><RelationSelect resource="branches" labelKey="name" value={f.branch_id} onChange={(v) => set("branch_id", v)} /></Field>
        <Field label="Gender"><Select value={f.gender} placeholder="Select..." options={["male", "female", "other"]} onChange={(e) => set("gender", e.target.value)} /></Field>
        <Field label="Date of birth"><input type="date" className="a-input" value={f.dob} onChange={(e) => set("dob", e.target.value)} /></Field>
        <Field label="Membership Plan (optional)" className="sm:col-span-2"><Select value={f.plan_id} placeholder="No plan yet (assign later)" options={(plans.data ?? []).map((p) => ({ value: p.id, label: `${p.name} - ${inr(p.price)} / ${p.duration_days}d` }))} onChange={(e) => set("plan_id", e.target.value)} /></Field>
        {f.plan_id && (
          <>
            <Field label="Payment method"><Select value={f.payment_method} options={["cash", "upi", "card", "pos"]} onChange={(e) => set("payment_method", e.target.value)} /></Field>
            <Field label="Amount received (₹)" help={plan ? `Plan price ${inr(plan.price)}` : undefined}><Input type="number" value={f.amount} placeholder={plan ? String(plan.price) : ""} onChange={(e) => set("amount", e.target.value)} /></Field>
            <Field label="Plan start date"><input type="date" className="a-input" value={f.start_date} onChange={(e) => set("start_date", e.target.value)} /></Field>
          </>
        )}
        <Field label="Emergency contact" className={f.plan_id ? "" : "sm:col-span-2"}><Input value={f.emergency_contact} onChange={(e) => set("emergency_contact", e.target.value)} /></Field>
        <Field label="Address" className="sm:col-span-2"><Textarea rows={2} value={f.address} onChange={(e) => set("address", e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

export function MembersPage() {
  const { can } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [createOpen, setCreateOpen] = useState(false);
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("-created_at");
  useEffect(() => { const t = setTimeout(() => { setDq(q); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  const params = { page, page_size: 20, q: dq, status, sort };
  const list = useQuery({ queryKey: ["members", params], queryFn: async () => asPaged(await api.get("/admin/members", params)), placeholderData: keepPreviousData, enabled: can("members:read") });
  if (!can("members:read")) return <Forbidden required="members:read" />;
  return (
    <div>
      <PageHeader title="Members" sub={list.data ? `${list.data.total} members` : undefined} actions={<div className="flex flex-wrap gap-2"><Button onClick={() => downloadCsv("/admin/export/members.csv", { q: dq, status }, "members.csv").catch((e) => toast.err(e.message))}><Download size={14} />Export CSV</Button>{can("members:create") && <Button variant="primary" onClick={() => setCreateOpen(true)}><Plus size={14} />New member</Button>}</div>} />
      <Card>
        <div className="a-bb flex flex-wrap gap-2 p-3">
          <div className="relative min-w-[200px] flex-1"><Search size={14} className="a-muted absolute left-2.5 top-2.5" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone, email..." className="!pl-8" aria-label="Search members" /></div>
          <Select className="!w-auto" aria-label="Status" value={status} placeholder="All memberships" options={["active", "expired", "none"]} onChange={(e) => { setStatus(e.target.value); setPage(1); }} />
        </div>
        {list.error ? <p className="p-6 text-center text-red-500">{(list.error as Error).message}</p> :
          <DataTable id="members" rows={list.data?.items ?? []} loading={list.isLoading} sort={sort} onSort={setSort} onRowClick={(r) => router.push(`/admin/members/${r.id}`)}
            columns={[{ key: "full_name", label: "Name", sortable: true }, { key: "phone", label: "Phone" }, { key: "email", label: "Email" }, { key: "active_subscription.plan_name", label: "Plan" }, { key: "membership_status", label: "Status", kind: "badge" }, { key: "active_subscription.end_date", label: "Expires", kind: "date" }, { key: "active_subscription.days_left", label: "Days left" }, { key: "last_visit", label: "Last visit", kind: "datetime", hidden: true }, { key: "created_at", label: "Joined", kind: "date", sortable: true, hidden: true }]}
            rowActions={(r) => <Link href={`/admin/members/${r.id}`} className="a-btn a-btn-sm">360</Link>} />}
        {list.data && <Pagination page={page} pageSize={20} total={list.data.total} onPage={setPage} />}
      </Card>
      <NewMemberModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}

export function SaleModal({ memberId, open, onClose }: { memberId: string; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const plans = useQuery({ queryKey: ["plans-all"], queryFn: async () => asPaged(await api.get("/admin/plans", { page_size: 100, is_active: "true" })).items, enabled: open });
  const [f, setF] = useState<Row>({ plan_id: "", branch_id: "", start_date: new Date().toISOString().slice(0, 10), gateway: "cash", total_fee: "", amount: "", notes: "", reference: "" });
  const set = (k: string, v: unknown) => setF((s) => ({ ...s, [k]: v }));
  const plan = plans.data?.find((p) => p.id === f.plan_id);
  const pay = useMutation({
    mutationFn: () => api.post(`/admin/members/${memberId}/subscriptions`, { plan_id: f.plan_id, branch_id: f.branch_id || undefined, start_date: f.start_date || undefined, method: f.gateway, total_fee: f.total_fee !== "" ? Number(f.total_fee) : undefined, amount: f.amount !== "" ? Number(f.amount) : undefined, coupon: f.coupon || undefined, reference: f.reference || undefined, notes: f.notes || undefined }),
    onSuccess: (r) => { toast.ok(`Subscription created - invoice ${r?.invoice_no ?? ""}`); void qc.invalidateQueries({ queryKey: ["member", memberId] }); onClose(); },
    onError: (e: Error) => toast.err(e.message),
  });
  return (
    <Modal open={open} onClose={onClose} title="Offline sale / POS" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!f.plan_id} loading={pay.isPending} onClick={() => pay.mutate()}><ShoppingCart size={14} />Record sale</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Plan" required className="sm:col-span-2"><Select value={f.plan_id} placeholder="Select a plan..." options={(plans.data ?? []).map((p) => ({ value: p.id, label: `${p.name} - ${inr(p.price)} / ${p.duration_days}d` }))} onChange={(e) => set("plan_id", e.target.value)} /></Field>
        <Field label="Branch"><RelationSelect resource="branches" labelKey="name" value={f.branch_id} onChange={(v) => set("branch_id", v)} /></Field>
        <Field label="Start date"><input type="date" className="a-input" value={f.start_date} onChange={(e) => set("start_date", e.target.value)} /></Field>
        <Field label="Payment method"><Select value={f.gateway} options={["cash", "upi", "card", "pos"]} onChange={(e) => set("gateway", e.target.value)} /></Field>
        <Field label="Amount received (₹)" help={plan ? `Plan price ${inr(plan.price)} - leave empty to charge plan price less coupon` : undefined}><Input type="number" value={f.amount} placeholder={plan ? String(plan.price) : ""} onChange={(e) => set("amount", e.target.value)} /></Field>
        <Field label="Coupon code"><Input value={f.coupon ?? ""} onChange={(e) => set("coupon", e.target.value.toUpperCase())} /></Field>
        <Field label="Reference / UPI txn id"><Input value={f.reference} onChange={(e) => set("reference", e.target.value)} /></Field>
        <Field label="Notes" className="sm:col-span-2"><Textarea rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

export function Member360() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState("overview");
  const [sale, setSale] = useState(false);
  const q = useQuery({ queryKey: ["member", id], queryFn: () => api.get(`/admin/members/${id}`), enabled: can("members:read") });
  const checkin = useMutation({ mutationFn: () => api.post("/admin/attendance/check-in", { member_id: id, method: "manual" }), onSuccess: (r) => { if (r?.allowed === false) toast.err(String(r.reason ?? "No active membership")); else { toast.ok(r?.duplicate ? "Already checked in a moment ago" : "Checked in"); void qc.invalidateQueries({ queryKey: ["member", id] }); } }, onError: (e: Error) => toast.err(e.message) });
  if (!can("members:read")) return <Forbidden required="members:read" />;
  if (q.isLoading) return <Skeleton className="h-64" />;
  if (q.error) return <Card className="p-6 text-red-500">{(q.error as Error).message}</Card>;
  const d = q.data!;
  const p = (d.profile ?? d.user ?? d) as Row;
  const subs = asArr(d.subscriptions);
  const pays = asArr(d.payments);
  const att = asArr(d.attendance);
  const crm = (d.crm_profile ?? null) as Row | null;
  const activities = asArr(d.activities);
  const progress = asArr(d.progress);
  const ptPackages = asArr(d.pt_packages);
  const checkins = asArr(d.checkins);
  const prs = asArr(d.prs);
  const freezeSub = useMutation({
    mutationFn: (subId: string) => api.post(`/admin/members/${id}/subscriptions/${subId}/freeze`, { days: 7, reason: "Admin freeze" }),
    onSuccess: () => { toast.ok("Subscription frozen for 7 days"); void qc.invalidateQueries({ queryKey: ["member", id] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  const unfreezeSub = useMutation({
    mutationFn: (subId: string) => api.post(`/admin/members/${id}/subscriptions/${subId}/unfreeze`, {}),
    onSuccess: () => { toast.ok("Subscription unfrozen"); void qc.invalidateQueries({ queryKey: ["member", id] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  const [balSub, setBalSub] = useState<Row | null>(null);
  const [balAmt, setBalAmt] = useState("");
  const [balMethod, setBalMethod] = useState("cash");
  const collectBal = useMutation({
    mutationFn: () => api.post(`/admin/members/${id}/subscriptions/${balSub?.id}/collect-balance`, { amount: Number(balAmt), method: balMethod }),
    onSuccess: () => { toast.ok("Balance collected"); setBalSub(null); setBalAmt(""); void qc.invalidateQueries({ queryKey: ["member", id] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  const current = subs.find((s) => s.status === "active") ?? subs[0];
  const daysLeft = current?.end_date ? Math.ceil((new Date(current.end_date).getTime() - Date.now()) / 864e5) : null;
  const stats = (d.stats ?? {}) as Row;
  return (
    <div className="space-y-4">
      <Link href="/admin/members" className="a-muted inline-flex items-center gap-1 hover:underline"><ArrowLeft size={14} />Members</Link>
      <Card className="flex flex-wrap items-center gap-3 p-3 sm:gap-4 sm:p-4">
        <div className="a-accent-bg flex h-14 w-14 items-center justify-center rounded-full font-display text-xl font-bold">{String(p.full_name ?? "?").slice(0, 1)}</div>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-xl font-bold">{p.full_name}</h1>
          <p className="a-muted break-words">{p.email} - {p.phone ?? "no phone"} - joined {fdate(p.created_at)}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">{stats.total_visits != null && <Badge tone="info">{String(stats.total_visits)} visits</Badge>}{stats.lifetime_value != null && <Badge tone="ok">LTV {inr(stats.lifetime_value)}</Badge>}{current && <Badge>{current.status}</Badge>}{current && <Badge tone="info">{current.plan_name ?? "Plan"}</Badge>}{daysLeft !== null && <Badge tone={daysLeft < 0 ? "bad" : daysLeft <= 7 ? "warn" : "ok"}>{daysLeft < 0 ? `expired ${-daysLeft}d ago` : `${daysLeft} days left`}</Badge>}</div>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          {p.phone && <a className="a-btn" href={`tel:${p.phone}`}><Phone size={14} />Call</a>}
          {p.phone && <a className="a-btn" href={waLink(p.phone)} target="_blank" rel="noreferrer"><MessageCircle size={14} />WhatsApp</a>}
          {can("attendance:create") && <Button loading={checkin.isPending} onClick={() => checkin.mutate()}><ScanLine size={14} />Check in</Button>}
          {can("memberships:create") ? <Button variant="primary" onClick={() => setSale(true)}><Plus size={14} />Add subscription / sale</Button> : null}
        </div>
      </Card>
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: "overview", label: "Profile" },
        { id: "crm", label: "CRM & Goals" },
        { id: "timeline", label: `Timeline (${activities.length})` },
        { id: "bca", label: `Body & BCA (${progress.length})` },
        { id: "prs", label: `Strength PRs (${prs.length})` },
        { id: "pt", label: `PT & Check-ins (${ptPackages.length})` },
        { id: "subs", label: `Subscriptions (${subs.length})` },
        { id: "pay", label: `Payments (${pays.length})` },
        { id: "att", label: `Attendance (${att.length})` },
      ]} />
      {tab === "overview" && <Card className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
        {([["Gender", p.gender], ["Date of birth", p.dob && fdate(p.dob)], ["Address", p.address], ["Emergency contact", p.emergency_contact], ["Branch", p.branch?.name ?? p.branch_name], ["Assigned Coach", crm?.assigned_trainer_name], ["Goal", crm?.goal], ["Last login", p.last_login_at && fdt(p.last_login_at)], ["Verified", p.is_verified ? "Yes" : "No"], ["Active", p.is_active === false ? "No" : "Yes"]] as [string, unknown][]).map(([k, v]) => <div key={k}><p className="a-muted text-[11px] font-semibold uppercase">{k}</p><p>{v ? String(v) : "-"}</p></div>)}
      </Card>}
      {tab === "crm" && <CrmGoalTab memberId={id} crm={crm} />}
      {tab === "timeline" && <TimelineTab memberId={id} activities={activities} />}
      {tab === "bca" && <MeasurementsTab memberId={id} progress={progress} />}
      {tab === "prs" && <PrsTab memberId={id} prs={prs} />}
      {tab === "pt" && <PtAndCheckinsTab memberId={id} ptPackages={ptPackages} checkins={checkins} />}
      {tab === "subs" && <Card><div className="a-hscroll" tabIndex={0} role="region" aria-label="Subscriptions"><table className="a-table"><thead><tr><th>Plan</th><th>Status</th><th>Start</th><th>End</th><th>Total Fee</th><th>Paid</th><th>Due</th><th>Actions</th></tr></thead><tbody>{subs.map((s) => { const tf = Number(s.total_fee ?? s.amount_paid ?? 0); const pd = Number(s.amount_paid ?? 0); const due = Math.max(tf - pd, 0); return <tr key={s.id}><td>{s.plan_name ?? "-"}</td><td><Badge tone={s.status === "active" ? "ok" : s.status === "frozen" ? "warn" : "info"}>{s.status}</Badge></td><td>{fdate(s.start_date)}</td><td>{fdate(s.end_date)}</td><td>{inr(tf)}</td><td>{inr(pd)}</td><td>{due > 0 ? <Badge tone="warn">{inr(due)}</Badge> : <Badge tone="ok">Paid</Badge>}</td><td className="flex flex-wrap gap-1.5">{due > 0 && can("payments:create") && <Button size="sm" variant="primary" onClick={() => { setBalSub(s); setBalAmt(String(due)); }}>Collect Due</Button>}{can("memberships:update") && s.status === "active" && <Button size="sm" loading={freezeSub.isPending} onClick={() => freezeSub.mutate(s.id)}>Freeze 7d</Button>}{can("memberships:update") && s.status === "frozen" && <Button size="sm" variant="primary" loading={unfreezeSub.isPending} onClick={() => unfreezeSub.mutate(s.id)}>Unfreeze</Button>}</td></tr>; })}</tbody></table></div>{!subs.length && <EmptyState title="No subscriptions" />}</Card>}
      {tab === "pay" && <Card><div className="a-hscroll" tabIndex={0} role="region" aria-label="Payments"><table className="a-table"><thead><tr><th>Invoice</th><th>Date</th><th>Amount</th><th>Method</th><th>Status</th></tr></thead><tbody>{pays.map((s) => <tr key={s.id}><td>{s.invoice_no ?? "-"}</td><td>{fdt(s.created_at)}</td><td>{inr(s.amount)}</td><td>{s.gateway}</td><td><Badge>{s.status}</Badge></td></tr>)}</tbody></table></div>{!pays.length && <EmptyState title="No payments" />}</Card>}
      {tab === "att" && <Card><div className="a-hscroll" tabIndex={0} role="region" aria-label="Attendance"><table className="a-table"><thead><tr><th>Checked in</th><th>Checked out</th><th>Method</th><th>Branch</th></tr></thead><tbody>{att.map((s) => <tr key={s.id}><td>{fdt(s.checked_in_at)}</td><td>{fdt(s.checked_out_at)}</td><td><Badge>{s.method}</Badge></td><td>{s.branch_id ? String(s.branch_id).slice(0, 8) : "-"}</td></tr>)}</tbody></table></div>{!att.length && <EmptyState title="No attendance yet" />}</Card>}
      <SaleModal memberId={id} open={sale} onClose={() => setSale(false)} />
      <Modal open={!!balSub} onClose={() => setBalSub(null)} title="Collect Balance Due" footer={<><Button onClick={() => setBalSub(null)}>Cancel</Button><Button variant="primary" disabled={!balAmt} loading={collectBal.isPending} onClick={() => collectBal.mutate()}>Record Payment</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Amount (₹)"><Input type="number" value={balAmt} onChange={(e) => setBalAmt(e.target.value)} /></Field>
          <Field label="Method"><Select value={balMethod} options={["cash", "upi", "card", "pos"]} onChange={(e) => setBalMethod(e.target.value)} /></Field>
        </div>
      </Modal>
    </div>
  );
}

type Result = { ok: boolean; title: string; detail?: string; member?: Row; at: Date; retry?: Row };
export function CheckInPage() {
  const { can } = useAuth();
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [recent, setRecent] = useState<Result[]>([]);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { const t = setTimeout(() => setDq(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  useEffect(() => { ref.current?.focus(); }, [result]);
  const tokenText = extractToken(dq);
  const isToken = /^[A-Za-z0-9._-]{20,}$/.test(tokenText);
  const search = useQuery({ queryKey: ["checkin-search", dq], enabled: dq.length >= 2 && !isToken, queryFn: async () => asPaged(await api.get("/admin/members", { q: dq, page_size: 8 })).items });
  const go = useMutation({
    mutationFn: (body: Row) => api.post("/admin/attendance/check-in", body).then((r) => ({ r, body })),
    onSuccess: ({ r, body }) => {
      const m = (r.member as Row | undefined) ?? {};
      const sub = r.subscription as Row | undefined;
      const denied = r.allowed === false || r.ok === false;
      const res: Result = denied
        ? { ok: false, title: "Membership expired", member: m, detail: String(r.reason ?? "No active membership") + " - ask the member to renew.", at: new Date(), retry: { ...body, force: true } }
        : { ok: true, title: r.duplicate ? "Already checked in" : "Checked in", member: m, at: new Date(), detail: [sub?.plan_name, sub?.days_left != null ? `${sub.days_left} days left` : null, r.warning].filter(Boolean).join(" - ") };
      setResult(res); setRecent((x) => [res, ...x].slice(0, 12)); setQ("");
    },
    onError: (e: Error) => { const res: Result = { ok: false, title: e instanceof ApiError && e.status === 403 ? "Not allowed" : "Check-in failed", detail: e.message, at: new Date() }; setResult(res); setRecent((x) => [res, ...x].slice(0, 12)); },
  });
  const byToken = (t: string = tokenText) => go.mutate({ token: t, method: "qr" });
  const byMember = (m: Row) => go.mutate({ member_id: m.id, method: "manual" });
  if (!can("attendance:read") && !can("attendance:create")) return <Forbidden required="attendance:create" />;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="Check-in" sub="Scan a member QR with the camera, paste the code, or search by phone or name." actions={<QrScannerButton disabled={go.isPending} onScan={(t) => byToken(t)} />} />
      <Card className="p-4">
        <form onSubmit={(e) => { e.preventDefault(); if (isToken) byToken(); else if (search.data?.length === 1) byMember(search.data[0]); }}>
          <div className="relative"><ScanLine size={20} className="a-accent absolute left-3.5 top-3.5" aria-hidden="true" /><Input ref={ref} autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Paste QR code, or type phone / name..." className="!py-3 !pl-11 !text-base" aria-label="Member search" /></div>
        </form>
        {isToken && <Button variant="primary" className="mt-3 w-full" loading={go.isPending} onClick={() => byToken()}>Check in with QR token</Button>}
        {!isToken && dq.length >= 2 && (
          <ul className="mt-3 divide-y divide-[var(--line)]">
            {search.isLoading && <li className="p-3"><Skeleton className="h-8" /></li>}
            {search.data?.map((m) => (
              <li key={m.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1"><p className="font-semibold">{m.full_name}</p><p className="a-muted text-[12px]">{m.phone} {m.membership_status ? <Badge>{m.membership_status}</Badge> : null}</p></div>
                <Button variant="primary" loading={go.isPending} onClick={() => byMember(m)}>Check in</Button>
              </li>))}
            {search.data && !search.data.length && <li className="a-muted p-3 text-center">No member found</li>}
          </ul>)}
      </Card>
      {result && (
        <div role="status" aria-live="assertive" className={cn("flex flex-col items-center gap-2 rounded-2xl p-8 text-center text-white", result.ok ? "bg-green-600" : "bg-red-600")}>
          {result.ok ? <CheckCircle2 size={72} /> : <XCircle size={72} />}
          <p className="font-display text-2xl font-bold sm:text-3xl">{result.title}</p>
          {result.member?.full_name && <p className="text-xl">{String(result.member.full_name)}</p>}
          {result.detail && <p className="opacity-90">{result.detail}</p>}
          <div className="mt-2 flex flex-wrap justify-center gap-2"><Button className="!border-white/40 !bg-white/15 !text-white" onClick={() => setResult(null)}>Next member</Button>{result.retry && can("attendance:update") && <Button className="!border-white/40 !bg-white/15 !text-white" onClick={() => go.mutate(result.retry!)}>Check in anyway</Button>}</div>
        </div>)}
      {recent.length > 0 && <Card><CardHeader title="This session" /><ul className="divide-y divide-[var(--line)]">{recent.map((r, i) => <li key={i} className="flex items-center justify-between px-4 py-2"><span>{r.member?.full_name ?? r.title}</span><span className="flex items-center gap-2"><Badge tone={r.ok ? "ok" : "bad"}>{r.ok ? "in" : "denied"}</Badge><span className="a-muted text-[12px]">{fdate(r.at.toISOString(), "h:mm a")}</span></span></li>)}</ul></Card>}
    </div>
  );
}
