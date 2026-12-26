"use client";
import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, BellRing, CheckCircle2, Cpu, DollarSign, Dumbbell, FileSpreadsheet, Lock, Play, Plus, RefreshCw, Trash2, Upload, Users } from "lucide-react";
import { api, Row } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import { asArr, fdate, fdt, inr } from "@/lib/admin/util";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Skeleton, Tabs, Textarea, useToast } from "./ui";
import { RelationSelect } from "./fields";
import { Forbidden } from "./Shell";

const MUSCLES = ["chest", "back", "legs", "shoulders", "arms", "core", "cardio", "functional", "full_body"];

export function GymOpsHub() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState("compliance");

  // Exercise modal
  const [exOpen, setExOpen] = useState(false);
  const [exF, setExF] = useState<Row>({ name: "", muscle_group: "chest", equipment: "Barbell", default_sets: "3", default_reps: "10-12", video_url: "", instructions: "" });

  // Expense modal
  const [expOpen, setExpOpen] = useState(false);
  const [expF, setExpF] = useState<Row>({ title: "", category: "rent", amount: "", payment_method: "cash", notes: "" });

  // Locker modals
  const [locOpen, setLocOpen] = useState(false);
  const [locNum, setLocNum] = useState("");
  const [rentLoc, setRentLoc] = useState<Row | null>(null);
  const [rentF, setRentF] = useState<Row>({ user_id: "", ends_on: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10), fee: "300", amount_paid: "300" });

  // Payroll modals
  const [payOpen, setPayOpen] = useState(false);
  const [payF, setPayF] = useState<Row>({ user_id: "", month: new Date().toISOString().slice(0, 7), base_salary: "15000", deductions: "0" });

  // Biometric modal
  const [bioOpen, setBioOpen] = useState(false);
  const [bioF, setBioF] = useState<Row>({ name: "Main Gate ZKTeco", brand: "ZKTeco", device_ip: "192.168.1.201", serial_no: "" });

  // CSV Import
  const [csvKind, setCsvKind] = useState("leads");
  const [csvText, setCsvText] = useState("name,phone,email,notes\n");

  const comp = useQuery({ queryKey: ["ops-compliance"], queryFn: () => api.get("/admin/compliance/daily"), enabled: can("crm:read") });
  const exs = useQuery({ queryKey: ["ops-exercises"], queryFn: () => api.get("/admin/exercises"), enabled: can("workout_plans:read") });
  const exps = useQuery({ queryKey: ["ops-expenses"], queryFn: () => api.get("/admin/expenses"), enabled: can("reports:read") });
  const locs = useQuery({ queryKey: ["ops-lockers"], queryFn: () => api.get("/admin/lockers"), enabled: can("members:read") });
  const pay = useQuery({ queryKey: ["ops-payroll"], queryFn: () => api.get("/admin/payroll"), enabled: can("reports:read") });
  const autos = useQuery({ queryKey: ["ops-automations"], queryFn: () => api.get("/admin/automations"), enabled: can("crm:read") });
  const bios = useQuery({ queryKey: ["ops-biometrics"], queryFn: () => api.get("/admin/biometric-devices"), enabled: can("attendance:read") });

  const markMissed = useMutation({
    mutationFn: () => api.post("/admin/compliance/check-missed", {}),
    onSuccess: (r) => { toast.ok(`Marked ${r.missed_items_marked} missed & ${r.absent_marked} absent; admin notified`); void qc.invalidateQueries({ queryKey: ["ops-compliance"] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  const addEx = useMutation({
    mutationFn: () => api.post("/admin/exercises", { ...exF, default_sets: Number(exF.default_sets || 3) }),
    onSuccess: () => { toast.ok("Exercise added"); setExOpen(false); void qc.invalidateQueries({ queryKey: ["ops-exercises"] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  const delEx = useMutation({
    mutationFn: (id: string) => api.del(`/admin/exercises/${id}`),
    onSuccess: () => { toast.ok("Exercise removed"); void qc.invalidateQueries({ queryKey: ["ops-exercises"] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  const addExp = useMutation({
    mutationFn: () => api.post("/admin/expenses", { ...expF, amount: Number(expF.amount) }),
    onSuccess: () => { toast.ok("Expense recorded"); setExpOpen(false); void qc.invalidateQueries({ queryKey: ["ops-expenses"] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  const addLoc = useMutation({
    mutationFn: () => api.post("/admin/lockers", { number: locNum, size: "standard" }),
    onSuccess: () => { toast.ok("Locker added"); setLocOpen(false); setLocNum(""); void qc.invalidateQueries({ queryKey: ["ops-lockers"] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  const doRent = useMutation({
    mutationFn: () => api.post(`/admin/lockers/${rentLoc?.id}/rent`, { user_id: rentF.user_id, ends_on: rentF.ends_on, fee: Number(rentF.fee), amount_paid: Number(rentF.amount_paid) }),
    onSuccess: () => { toast.ok("Locker rented"); setRentLoc(null); void qc.invalidateQueries({ queryKey: ["ops-lockers"] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  const retLoc = useMutation({
    mutationFn: (id: string) => api.post(`/admin/lockers/${id}/return`, {}),
    onSuccess: () => { toast.ok("Locker returned"); void qc.invalidateQueries({ queryKey: ["ops-lockers"] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  const genPay = useMutation({
    mutationFn: () => api.post("/admin/payroll/generate", { user_id: payF.user_id, month: payF.month, base_salary: Number(payF.base_salary), deductions: Number(payF.deductions || 0) }),
    onSuccess: () => { toast.ok("Payroll generated"); setPayOpen(false); void qc.invalidateQueries({ queryKey: ["ops-payroll"] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  const payMark = useMutation({
    mutationFn: (id: string) => api.patch(`/admin/payroll/${id}`, {}),
    onSuccess: () => { toast.ok("Marked paid"); void qc.invalidateQueries({ queryKey: ["ops-payroll"] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  const runAutos = useMutation({
    mutationFn: () => api.post("/admin/automations/run-now", {}),
    onSuccess: (r) => { toast.ok(`Executed ${r.rules_executed} automation rules`); void qc.invalidateQueries({ queryKey: ["ops-automations"] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  const addBio = useMutation({
    mutationFn: () => api.post("/admin/biometric-devices", bioF),
    onSuccess: () => { toast.ok("Device registered"); setBioOpen(false); void qc.invalidateQueries({ queryKey: ["ops-biometrics"] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  const doImport = useMutation({
    mutationFn: () => api.post("/admin/crm/import-csv", { kind: csvKind, csv_text: csvText }),
    onSuccess: (r) => { toast.ok(`Imported ${r.imported} ${csvKind}`); },
    onError: (e: Error) => toast.err(e.message),
  });
  const syncSheet = useMutation({
    mutationFn: () => api.post("/admin/crm/sync-sheet", {}),
    onSuccess: (r) => { toast.ok(`Synced ${r.plans_synced} plans, ${r.members_imported} members, ${r.leads_imported} leads`); },
    onError: (e: Error) => toast.err(e.message),
  });

  if (!can("crm:read")) return <Forbidden required="crm:read" />;

  const compList = asArr(comp.data?.compliance);
  const absentList = asArr(comp.data?.absent_members);
  const exList = asArr(exs.data?.items);
  const expList = asArr(exps.data?.items);
  const expSum = (exps.data?.summary ?? {}) as Row;
  const locList = asArr(locs.data?.items);
  const locCounts = (locs.data?.counts ?? {}) as Row;
  const payRecs = asArr(pay.data?.records);
  const autoList = asArr(autos.data?.items);
  const bioList = asArr(bios.data?.items);

  return (
    <div className="space-y-4">
      <PageHeader title="Gym Operations & Compliance" sub="Daily workout/diet compliance, exercise library, expenses & P&L, lockers, payroll, automations & sheet sync." />
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: "compliance", label: `Compliance & Absences (${absentList.length})` },
        { id: "exercises", label: `Exercises (${exList.length})` },
        { id: "expenses", label: "Expenses & P&L" },
        { id: "lockers", label: `Lockers (${locCounts.total ?? 0})` },
        { id: "payroll", label: "Payroll & Targets" },
        { id: "automations", label: "Automations & Biometrics" },
        { id: "import", label: "CSV Import & Sheet Sync" },
      ]} />

      {tab === "compliance" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="a-muted text-sm">Date: <strong>{comp.data?.date ?? "-"}</strong> · Checked in today: <strong>{comp.data?.checked_in_count ?? 0}</strong> · Absent active members: <strong>{absentList.length}</strong></p>
            <Button variant="primary" loading={markMissed.isPending} onClick={() => markMissed.mutate()}><BellRing size={14} />Mark Missed &amp; Notify Admin</Button>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <div className="a-bb p-3"><h3 className="font-semibold">Today&apos;s Exercise &amp; Diet Compliance</h3></div>
              <div className="a-hscroll"><table className="a-table"><thead><tr><th>Member</th><th>Done</th><th>Pending</th><th>Missed</th></tr></thead><tbody>
                {compList.map((c) => <tr key={c.user_id}><td><Link href={`/admin/members/${c.user_id}`} className="font-semibold hover:underline">{c.full_name}</Link></td><td><Badge tone="ok">{c.completed}</Badge></td><td><Badge tone="warn">{c.pending}</Badge></td><td><Badge tone="bad">{c.missed}</Badge></td></tr>)}
              </tbody></table></div>
              {!compList.length && <EmptyState title="No members checked in yet today" />}
            </Card>
            <Card>
              <div className="a-bb p-3"><h3 className="flex items-center gap-1.5 font-semibold"><AlertTriangle size={15} className="text-amber-500" />Absent Active Members Today ({absentList.length})</h3></div>
              <div className="a-hscroll max-h-96 overflow-y-auto"><table className="a-table"><thead><tr><th>Member</th><th>Shift</th><th>Phone</th></tr></thead><tbody>
                {absentList.map((a) => <tr key={a.user_id}><td><Link href={`/admin/members/${a.user_id}`} className="font-semibold hover:underline">{a.full_name}</Link></td><td>{a.shift ?? "-"}</td><td>{a.phone ?? "-"}</td></tr>)}
              </tbody></table></div>
              {!absentList.length && <EmptyState title="All active members checked in!" />}
            </Card>
          </div>
        </div>
      )}

      {tab === "exercises" && (
        <div className="space-y-3">
          <div className="flex justify-end"><Button variant="primary" onClick={() => setExOpen(true)}><Plus size={14} />Add Exercise</Button></div>
          <Card>
            <div className="a-hscroll"><table className="a-table"><thead><tr><th>Exercise</th><th>Muscle Group</th><th>Equipment</th><th>Default</th><th>Action</th></tr></thead><tbody>
              {exList.map((e) => <tr key={e.id}><td className="font-semibold">{e.name}</td><td><Badge tone="info">{e.muscle_group}</Badge></td><td>{e.equipment ?? "-"}</td><td>{e.default_sets} × {e.default_reps}</td><td><Button size="sm" onClick={() => delEx.mutate(e.id)}><Trash2 size={13} /></Button></td></tr>)}
            </tbody></table></div>
          </Card>
        </div>
      )}

      {tab === "expenses" && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <Card className="p-3"><p className="a-muted text-xs font-semibold uppercase">Total Revenue</p><p className="mt-1 font-display text-2xl font-bold">{inr(expSum.total_revenue ?? 0)}</p></Card>
            <Card className="p-3"><p className="a-muted text-xs font-semibold uppercase">Total Expenses</p><p className="mt-1 font-display text-2xl font-bold text-amber-500">{inr(expSum.total_expenses ?? 0)}</p></Card>
            <Card className="p-3"><p className="a-muted text-xs font-semibold uppercase">Net Profit / Loss</p><p className="mt-1 font-display text-2xl font-bold text-emerald-500">{inr(expSum.net_profit ?? 0)}</p></Card>
          </div>
          <div className="flex justify-end"><Button variant="primary" onClick={() => setExpOpen(true)}><DollarSign size={14} />Record Expense</Button></div>
          <Card>
            <div className="a-hscroll"><table className="a-table"><thead><tr><th>Date</th><th>Title</th><th>Category</th><th>Amount</th><th>Method</th></tr></thead><tbody>
              {expList.map((x) => <tr key={x.id}><td>{fdate(x.expense_date)}</td><td className="font-semibold">{x.title}</td><td><Badge>{x.category}</Badge></td><td>{inr(x.amount)}</td><td>{x.payment_method}</td></tr>)}
            </tbody></table></div>
            {!expList.length && <EmptyState title="No expenses recorded yet" />}
          </Card>
        </div>
      )}

      {tab === "lockers" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2"><Badge tone="ok">Vacant: {locCounts.vacant ?? 0}</Badge><Badge tone="warn">Occupied: {locCounts.occupied ?? 0}</Badge><Badge>Total: {locCounts.total ?? 0}</Badge></div>
            <Button variant="primary" onClick={() => setLocOpen(true)}><Lock size={14} />Add Locker</Button>
          </div>
          <Card>
            <div className="a-hscroll"><table className="a-table"><thead><tr><th>Locker #</th><th>Size</th><th>Status</th><th>Rented To</th><th>Ends</th><th>Action</th></tr></thead><tbody>
              {locList.map((l) => <tr key={l.id}><td className="font-semibold">{l.number}</td><td>{l.size}</td><td><Badge tone={l.status === "vacant" ? "ok" : "warn"}>{l.status}</Badge></td><td>{l.rental?.member_name ?? "-"}</td><td>{l.rental ? fdate(l.rental.ends_on) : "-"}</td><td>{l.status === "vacant" ? <Button size="sm" variant="primary" onClick={() => setRentLoc(l)}>Rent</Button> : <Button size="sm" onClick={() => retLoc.mutate(l.id)}>Return</Button>}</td></tr>)}
            </tbody></table></div>
            {!locList.length && <EmptyState title="No lockers added yet" />}
          </Card>
        </div>
      )}

      {tab === "payroll" && (
        <div className="space-y-3">
          <div className="flex justify-end"><Button variant="primary" onClick={() => setPayOpen(true)}><Users size={14} />Generate Payroll Slip</Button></div>
          <Card>
            <div className="a-hscroll"><table className="a-table"><thead><tr><th>Staff</th><th>Month</th><th>Base</th><th>PT Commission</th><th>Net Pay</th><th>Status</th><th>Action</th></tr></thead><tbody>
              {payRecs.map((r) => <tr key={r.id}><td className="font-semibold">{r.staff_name}</td><td>{r.month}</td><td>{inr(r.base_salary)}</td><td>{inr(r.commission_amount)}</td><td className="font-bold">{inr(r.net_pay)}</td><td><Badge tone={r.status === "paid" ? "ok" : "warn"}>{r.status}</Badge></td><td>{r.status !== "paid" && <Button size="sm" variant="primary" onClick={() => payMark.mutate(r.id)}><CheckCircle2 size={13} />Mark Paid</Button>}</td></tr>)}
            </tbody></table></div>
            {!payRecs.length && <EmptyState title="No payroll slips generated yet" />}
          </Card>
        </div>
      )}

      {tab === "automations" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <div className="a-bb flex items-center justify-between p-3"><h3 className="font-semibold">Automation Rules</h3><Button size="sm" variant="primary" loading={runAutos.isPending} onClick={() => runAutos.mutate()}><Play size={13} />Run Now</Button></div>
            <div className="a-hscroll"><table className="a-table"><thead><tr><th>Rule</th><th>Trigger</th><th>Channel</th><th>Runs</th></tr></thead><tbody>
              {autoList.map((a) => <tr key={a.id}><td className="font-semibold">{a.name}</td><td><Badge>{a.trigger}</Badge></td><td>{a.channel}</td><td>{a.runs_count}</td></tr>)}
            </tbody></table></div>
          </Card>
          <Card>
            <div className="a-bb flex items-center justify-between p-3"><h3 className="flex items-center gap-1.5 font-semibold"><Cpu size={15} />Biometric Devices</h3><Button size="sm" onClick={() => setBioOpen(true)}><Plus size={13} />Add Device</Button></div>
            <div className="a-hscroll"><table className="a-table"><thead><tr><th>Name</th><th>Brand</th><th>IP</th><th>Last Sync</th></tr></thead><tbody>
              {bioList.map((b) => <tr key={b.id}><td className="font-semibold">{b.name}</td><td><Badge tone="info">{b.brand}</Badge></td><td>{b.device_ip ?? "-"}</td><td>{b.last_sync_at ? fdt(b.last_sync_at) : "Never"}</td></tr>)}
            </tbody></table></div>
            {!bioList.length && <EmptyState title="No biometric devices registered" />}
          </Card>
        </div>
      )}

      {tab === "import" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="space-y-3 p-4">
            <h3 className="flex items-center gap-1.5 font-semibold"><FileSpreadsheet size={16} />Google Sheet Sync (Jaisinghpura Khor)</h3>
            <p className="a-muted text-sm">Sync the 19 Ratelist membership plans, FMF Sales customers, and Walking leads from the configured Jaipur gym sheet.</p>
            <Button variant="primary" loading={syncSheet.isPending} onClick={() => syncSheet.mutate()}><RefreshCw size={14} />Sync Sheet Data Now</Button>
          </Card>
          <Card className="space-y-3 p-4">
            <h3 className="flex items-center gap-1.5 font-semibold"><Upload size={16} />Bulk CSV Import</h3>
            <Field label="Import Type"><Select value={csvKind} options={["leads", "members"]} onChange={(e) => setCsvKind(e.target.value)} /></Field>
            <Field label="Paste CSV (headers: name,phone,email,notes)"><Textarea rows={4} value={csvText} onChange={(e) => setCsvText(e.target.value)} /></Field>
            <Button variant="primary" loading={doImport.isPending} onClick={() => doImport.mutate()}>Import CSV</Button>
          </Card>
        </div>
      )}

      <Modal open={exOpen} onClose={() => setExOpen(false)} title="Add Exercise" footer={<><Button onClick={() => setExOpen(false)}>Cancel</Button><Button variant="primary" disabled={!exF.name} loading={addEx.isPending} onClick={() => addEx.mutate()}>Save</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" required className="sm:col-span-2"><Input value={exF.name} onChange={(e) => setExF((s) => ({ ...s, name: e.target.value }))} /></Field>
          <Field label="Muscle Group"><Select value={exF.muscle_group} options={MUSCLES} onChange={(e) => setExF((s) => ({ ...s, muscle_group: e.target.value }))} /></Field>
          <Field label="Equipment"><Input value={exF.equipment} onChange={(e) => setExF((s) => ({ ...s, equipment: e.target.value }))} /></Field>
          <Field label="Sets"><Input type="number" value={exF.default_sets} onChange={(e) => setExF((s) => ({ ...s, default_sets: e.target.value }))} /></Field>
          <Field label="Reps"><Input value={exF.default_reps} onChange={(e) => setExF((s) => ({ ...s, default_reps: e.target.value }))} /></Field>
          <Field label="YouTube / Video URL" className="sm:col-span-2"><Input value={exF.video_url} onChange={(e) => setExF((s) => ({ ...s, video_url: e.target.value }))} /></Field>
        </div>
      </Modal>

      <Modal open={expOpen} onClose={() => setExpOpen(false)} title="Record Expense" footer={<><Button onClick={() => setExpOpen(false)}>Cancel</Button><Button variant="primary" disabled={!expF.title || !expF.amount} loading={addExp.isPending} onClick={() => addExp.mutate()}>Save</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Title" required className="sm:col-span-2"><Input value={expF.title} onChange={(e) => setExpF((s) => ({ ...s, title: e.target.value }))} /></Field>
          <Field label="Category"><Select value={expF.category} options={["rent", "electricity", "salary", "equipment", "maintenance", "marketing", "general"]} onChange={(e) => setExpF((s) => ({ ...s, category: e.target.value }))} /></Field>
          <Field label="Amount (₹)" required><Input type="number" value={expF.amount} onChange={(e) => setExpF((s) => ({ ...s, amount: e.target.value }))} /></Field>
          <Field label="Method"><Select value={expF.payment_method} options={["cash", "upi", "card", "bank"]} onChange={(e) => setExpF((s) => ({ ...s, payment_method: e.target.value }))} /></Field>
        </div>
      </Modal>

      <Modal open={locOpen} onClose={() => setLocOpen(false)} title="Add Locker" footer={<><Button onClick={() => setLocOpen(false)}>Cancel</Button><Button variant="primary" disabled={!locNum} loading={addLoc.isPending} onClick={() => addLoc.mutate()}>Save</Button></>}>
        <Field label="Locker Number" required><Input value={locNum} onChange={(e) => setLocNum(e.target.value)} placeholder="e.g. L-01" /></Field>
      </Modal>

      <Modal open={!!rentLoc} onClose={() => setRentLoc(null)} title={`Rent Locker ${rentLoc?.number ?? ""}`} footer={<><Button onClick={() => setRentLoc(null)}>Cancel</Button><Button variant="primary" disabled={!rentF.user_id} loading={doRent.isPending} onClick={() => doRent.mutate()}>Confirm Rental</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Member" required className="sm:col-span-2"><RelationSelect resource="members" labelKey="full_name" value={rentF.user_id} onChange={(v) => setRentF((s) => ({ ...s, user_id: v }))} /></Field>
          <Field label="Ends on"><input type="date" className="a-input" value={rentF.ends_on} onChange={(e) => setRentF((s) => ({ ...s, ends_on: e.target.value }))} /></Field>
          <Field label="Fee (₹)"><Input type="number" value={rentF.fee} onChange={(e) => setRentF((s) => ({ ...s, fee: e.target.value }))} /></Field>
          <Field label="Paid (₹)"><Input type="number" value={rentF.amount_paid} onChange={(e) => setRentF((s) => ({ ...s, amount_paid: e.target.value }))} /></Field>
        </div>
      </Modal>

      <Modal open={payOpen} onClose={() => setPayOpen(false)} title="Generate Payroll Slip" footer={<><Button onClick={() => setPayOpen(false)}>Cancel</Button><Button variant="primary" disabled={!payF.user_id} loading={genPay.isPending} onClick={() => genPay.mutate()}>Generate</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Staff / Trainer" required className="sm:col-span-2"><RelationSelect resource="users" labelKey="full_name" value={payF.user_id} onChange={(v) => setPayF((s) => ({ ...s, user_id: v }))} /></Field>
          <Field label="Month (YYYY-MM)"><Input value={payF.month} onChange={(e) => setPayF((s) => ({ ...s, month: e.target.value }))} /></Field>
          <Field label="Base Salary (₹)"><Input type="number" value={payF.base_salary} onChange={(e) => setPayF((s) => ({ ...s, base_salary: e.target.value }))} /></Field>
          <Field label="Deductions (₹)"><Input type="number" value={payF.deductions} onChange={(e) => setPayF((s) => ({ ...s, deductions: e.target.value }))} /></Field>
        </div>
      </Modal>

      <Modal open={bioOpen} onClose={() => setBioOpen(false)} title="Register Biometric Device" footer={<><Button onClick={() => setBioOpen(false)}>Cancel</Button><Button variant="primary" disabled={!bioF.name} loading={addBio.isPending} onClick={() => addBio.mutate()}>Save</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Device Name" required className="sm:col-span-2"><Input value={bioF.name} onChange={(e) => setBioF((s) => ({ ...s, name: e.target.value }))} /></Field>
          <Field label="Brand"><Select value={bioF.brand} options={["ZKTeco", "eSSL", "Other"]} onChange={(e) => setBioF((s) => ({ ...s, brand: e.target.value }))} /></Field>
          <Field label="Device IP"><Input value={bioF.device_ip} onChange={(e) => setBioF((s) => ({ ...s, device_ip: e.target.value }))} /></Field>
          <Field label="Serial No" className="sm:col-span-2"><Input value={bioF.serial_no} onChange={(e) => setBioF((s) => ({ ...s, serial_no: e.target.value }))} /></Field>
        </div>
      </Modal>
    </div>
  );
}
