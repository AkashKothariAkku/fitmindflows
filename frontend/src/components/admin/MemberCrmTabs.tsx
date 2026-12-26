"use client";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Dumbbell, Plus, ShieldCheck } from "lucide-react";
import { api, Row } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import { asArr, fdate, fdt, inr } from "@/lib/admin/util";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Select, Textarea, useToast } from "./ui";
import { RelationSelect } from "./fields";

const GOALS = ["bulking", "cutting", "recomp", "contest_prep", "powerlifting", "general_fitness"];
const EXP = ["beginner", "intermediate", "advanced", "competitive"];
const ACT_KINDS = ["note", "call", "whatsapp", "email", "check_in_review"];

export function CrmGoalTab({ memberId, crm }: { memberId: string; crm: Row | null }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const canEdit = can("crm:update");
  const [f, setF] = useState<Row>({
    goal: crm?.goal ?? "",
    experience_level: crm?.experience_level ?? "",
    training_split: crm?.training_split ?? "",
    height_cm: crm?.height_cm ?? "",
    target_weight_kg: crm?.target_weight_kg ?? "",
    target_body_fat: crm?.target_body_fat ?? "",
    assigned_trainer_id: crm?.assigned_trainer_id ?? "",
    tagsText: asArr(crm?.tags).join(", "),
    injuries: crm?.injuries ?? "",
    medical_conditions: crm?.medical_conditions ?? "",
    supplement_stack: crm?.supplement_stack ?? "",
    notes: crm?.notes ?? "",
  });
  const set = (k: string, v: unknown) => setF((s) => ({ ...s, [k]: v }));
  const save = useMutation({
    mutationFn: (extra: Row = {}) => api.patch(`/admin/members/${memberId}/crm-profile`, {
      goal: f.goal || null,
      experience_level: f.experience_level || null,
      training_split: f.training_split || null,
      height_cm: f.height_cm !== "" ? Number(f.height_cm) : null,
      target_weight_kg: f.target_weight_kg !== "" ? Number(f.target_weight_kg) : null,
      target_body_fat: f.target_body_fat !== "" ? Number(f.target_body_fat) : null,
      assigned_trainer_id: f.assigned_trainer_id || null,
      tags: String(f.tagsText ?? "").split(",").map((t) => t.trim()).filter(Boolean),
      injuries: f.injuries || null,
      medical_conditions: f.medical_conditions || null,
      supplement_stack: f.supplement_stack || null,
      notes: f.notes || null,
      ...extra,
    }),
    onSuccess: () => { toast.ok("CRM profile saved"); void qc.invalidateQueries({ queryKey: ["member", memberId] }); },
    onError: (e: Error) => toast.err(e.message),
  });

  return (
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge tone={crm?.waiver_signed_at ? "ok" : "warn"}>
            <ShieldCheck size={12} className="mr-1 inline" />
            {crm?.waiver_signed_at ? `Waiver signed ${fdate(crm.waiver_signed_at)}` : "PAR-Q / Waiver pending"}
          </Badge>
          {asArr(crm?.tags).map((t, i) => <Badge key={i} tone="info">{String(t)}</Badge>)}
        </div>
        {canEdit && !crm?.waiver_signed_at && (
          <Button size="sm" onClick={() => save.mutate({ sign_waiver: true })} loading={save.isPending}>Mark PAR-Q & Waiver Signed</Button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Bodybuilding Goal"><Select disabled={!canEdit} value={f.goal} placeholder="Select goal..." options={GOALS} onChange={(e) => set("goal", e.target.value)} /></Field>
        <Field label="Experience Level"><Select disabled={!canEdit} value={f.experience_level} placeholder="Select level..." options={EXP} onChange={(e) => set("experience_level", e.target.value)} /></Field>
        <Field label="Training Split"><Input disabled={!canEdit} value={f.training_split} placeholder="e.g. Push / Pull / Legs" onChange={(e) => set("training_split", e.target.value)} /></Field>
        <Field label="Height (cm)"><Input disabled={!canEdit} type="number" value={f.height_cm} onChange={(e) => set("height_cm", e.target.value)} /></Field>
        <Field label="Target Weight (kg)"><Input disabled={!canEdit} type="number" value={f.target_weight_kg} onChange={(e) => set("target_weight_kg", e.target.value)} /></Field>
        <Field label="Target Body Fat (%)"><Input disabled={!canEdit} type="number" value={f.target_body_fat} onChange={(e) => set("target_body_fat", e.target.value)} /></Field>
        <Field label="Assigned Coach / Trainer"><RelationSelect resource="trainers" labelKey="name" value={f.assigned_trainer_id} onChange={(v) => set("assigned_trainer_id", v)} /></Field>
        <Field label="Tags (comma separated)" className="sm:col-span-2"><Input disabled={!canEdit} value={f.tagsText} placeholder="VIP, Contest Prep, PT Client" onChange={(e) => set("tagsText", e.target.value)} /></Field>
        <Field label="Injuries / Limitations" className="sm:col-span-2"><Textarea disabled={!canEdit} rows={2} value={f.injuries} placeholder="e.g. L4-L5 disc, left shoulder impingement" onChange={(e) => set("injuries", e.target.value)} /></Field>
        <Field label="Supplement Stack"><Textarea disabled={!canEdit} rows={2} value={f.supplement_stack} placeholder="Whey, Creatine 5g, Omega-3..." onChange={(e) => set("supplement_stack", e.target.value)} /></Field>
      </div>
      {canEdit && <div className="flex justify-end"><Button variant="primary" loading={save.isPending} onClick={() => save.mutate({})}>Save CRM Profile</Button></div>}
    </Card>
  );
}

export function TimelineTab({ memberId, activities }: { memberId: string; activities: Row[] }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [kind, setKind] = useState("note");
  const [summary, setSummary] = useState("");
  const add = useMutation({
    mutationFn: () => api.post(`/admin/members/${memberId}/activities`, { kind, summary }),
    onSuccess: () => { setSummary(""); toast.ok("Activity logged"); void qc.invalidateQueries({ queryKey: ["member", memberId] }); },
    onError: (e: Error) => toast.err(e.message),
  });

  return (
    <div className="space-y-4">
      {can("crm:create") && (
        <Card className="p-3">
          <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (summary.trim()) add.mutate(); }}>
            <Select className="!w-auto" value={kind} options={ACT_KINDS} onChange={(e) => setKind(e.target.value)} />
            <Input className="min-w-[220px] flex-1" value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Log a call, WhatsApp chat, or coach note..." />
            <Button variant="primary" type="submit" disabled={!summary.trim()} loading={add.isPending}><Plus size={14} />Log</Button>
          </form>
        </Card>
      )}
      <Card>
        <ul className="divide-y divide-[var(--line)]">
          {activities.map((a) => (
            <li key={a.id} className="flex items-start justify-between gap-3 px-4 py-3">
              <div>
                <div className="flex items-center gap-2"><Badge tone="info">{a.kind}</Badge><span className="font-medium">{a.summary}</span></div>
                {a.details && <p className="a-muted mt-1 text-sm">{a.details}</p>}
              </div>
              <div className="a-muted shrink-0 text-right text-[12px]"><p>{a.actor_name ?? "System"}</p><p>{fdt(a.created_at)}</p></div>
            </li>
          ))}
        </ul>
        {!activities.length && <EmptyState title="No CRM activities yet" />}
      </Card>
    </div>
  );
}

export function MeasurementsTab({ memberId, progress }: { memberId: string; progress: Row[] }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<Row>({ weight_kg: "", body_fat: "", muscle_mass_kg: "", bmr_kcal: "", chest: "", shoulders: "", waist: "", arms_left: "", arms_right: "", thighs_left: "", thighs_right: "", calves: "", photosText: "", notes: "" });
  const set = (k: string, v: string) => setF((s) => ({ ...s, [k]: v }));
  const num = (v: unknown) => (v !== "" && v != null ? Number(v) : undefined);

  const save = useMutation({
    mutationFn: () => api.post(`/admin/members/${memberId}/measurements`, {
      weight_kg: num(f.weight_kg), body_fat: num(f.body_fat), muscle_mass_kg: num(f.muscle_mass_kg),
      bmr_kcal: num(f.bmr_kcal), chest: num(f.chest), shoulders: num(f.shoulders), waist: num(f.waist),
      arms_left: num(f.arms_left), arms_right: num(f.arms_right), thighs_left: num(f.thighs_left),
      thighs_right: num(f.thighs_right), calves: num(f.calves),
      photos: String(f.photosText ?? "").split(",").map((s) => s.trim()).filter(Boolean),
      notes: f.notes || undefined,
    }),
    onSuccess: () => { toast.ok("Measurements logged"); setOpen(false); void qc.invalidateQueries({ queryKey: ["member", memberId] }); },
    onError: (e: Error) => toast.err(e.message),
  });

  const withPhotos = progress.filter((p) => asArr(p.photos).length > 0);
  const latest = withPhotos[0];
  const earliest = withPhotos.length > 1 ? withPhotos[withPhotos.length - 1] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={() => window.print()}>Print / Save Progress PDF</Button>
        {can("crm:update") && <Button variant="primary" onClick={() => setOpen(true)}><Plus size={14} />Log BCA / Measurements</Button>}
      </div>
      {latest && earliest && (
        <Card className="p-4">
          <h3 className="mb-3 font-semibold">Transformation Comparison (Before vs Latest)</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            {[{ lbl: "Before", row: earliest }, { lbl: "Latest", row: latest }].map(({ lbl, row }) => (
              <div key={lbl} className="space-y-2">
                <div className="flex items-center justify-between"><Badge tone={lbl === "Latest" ? "ok" : "info"}>{lbl}: {fdate(row.date)}</Badge><span className="text-sm">{row.weight_kg ? `${row.weight_kg} kg` : ""} {row.body_fat ? `· ${row.body_fat}% BF` : ""}</span></div>
                <div className="grid grid-cols-3 gap-2">{asArr(row.photos).slice(0, 3).map((u, idx) => <img key={idx} src={String(u)} alt={`${lbl} ${idx + 1}`} className="h-32 w-full rounded-lg object-cover" />)}</div>
              </div>
            ))}
          </div>
        </Card>
      )}
      <Card>
        <div className="a-hscroll"><table className="a-table">
          <thead><tr><th>Date</th><th>Weight</th><th>BF %</th><th>SMM</th><th>Chest</th><th>Shoulders</th><th>Waist</th><th>Arms L/R</th><th>Thighs L/R</th><th>Calves</th></tr></thead>
          <tbody>{progress.map((p) => (
            <tr key={p.id}>
              <td>{fdate(p.date)}</td><td>{p.weight_kg ?? "-"}</td><td>{p.body_fat ?? "-"}</td><td>{p.muscle_mass_kg ?? "-"}</td>
              <td>{p.chest ?? "-"}</td><td>{p.shoulders ?? "-"}</td><td>{p.waist ?? "-"}</td>
              <td>{[p.arms_left ?? p.arms, p.arms_right].filter(Boolean).join(" / ") || "-"}</td>
              <td>{[p.thighs_left ?? p.thighs, p.thighs_right].filter(Boolean).join(" / ") || "-"}</td>
              <td>{p.calves ?? "-"}</td>
            </tr>
          ))}</tbody>
        </table></div>
        {!progress.length && <EmptyState title="No BCA or body measurements logged" />}
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title="Log BCA & Body Measurements" footer={<><Button onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" loading={save.isPending} onClick={() => save.mutate()}>Save</Button></>}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[["weight_kg", "Weight (kg)"], ["body_fat", "Body Fat (%)"], ["muscle_mass_kg", "Muscle Mass (kg)"], ["bmr_kcal", "BMR (kcal)"], ["chest", "Chest (cm)"], ["shoulders", "Shoulders (cm)"], ["waist", "Waist (cm)"], ["arms_left", "Arm L (cm)"], ["arms_right", "Arm R (cm)"], ["thighs_left", "Thigh L (cm)"], ["thighs_right", "Thigh R (cm)"], ["calves", "Calves (cm)"]].map(([k, lbl]) => (
            <Field key={k} label={lbl}><Input type="number" value={f[k]} onChange={(e) => set(k, e.target.value)} /></Field>
          ))}
          <Field label="Progress Photo URLs (comma separated)" className="col-span-2 sm:col-span-3"><Input value={f.photosText} onChange={(e) => set("photosText", e.target.value)} placeholder="https://.../front.jpg, https://.../back.jpg" /></Field>
          <Field label="Notes" className="col-span-2 sm:col-span-3"><Textarea rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
        </div>
      </Modal>
    </div>
  );
}

export function PrsTab({ memberId, prs }: { memberId: string; prs: Row[] }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [exercise, setExercise] = useState("Bench Press");
  const [weight, setWeight] = useState("");
  const [reps, setReps] = useState("1");
  const add = useMutation({
    mutationFn: () => api.post(`/admin/members/${memberId}/prs`, { exercise, weight_kg: Number(weight), reps: Number(reps || 1) }),
    onSuccess: () => { setWeight(""); toast.ok("PR recorded"); void qc.invalidateQueries({ queryKey: ["member", memberId] }); },
    onError: (e: Error) => toast.err(e.message),
  });

  return (
    <div className="space-y-4">
      {can("crm:update") && (
        <Card className="p-3">
          <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (weight) add.mutate(); }}>
            <Input className="min-w-[180px] flex-1" value={exercise} onChange={(e) => setExercise(e.target.value)} placeholder="Exercise (Bench, Squat, Deadlift...)" />
            <Input className="!w-28" type="number" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="Weight kg" />
            <Input className="!w-24" type="number" value={reps} onChange={(e) => setReps(e.target.value)} placeholder="Reps" />
            <Button variant="primary" type="submit" disabled={!weight} loading={add.isPending}><Dumbbell size={14} />Log PR</Button>
          </form>
        </Card>
      )}
      <Card>
        <div className="a-hscroll"><table className="a-table">
          <thead><tr><th>Date</th><th>Exercise</th><th>Weight</th><th>Reps</th><th>Est. 1RM</th></tr></thead>
          <tbody>{prs.map((r) => <tr key={r.id}><td>{fdate(r.recorded_at)}</td><td className="font-semibold">{r.exercise}</td><td>{r.weight_kg} kg</td><td>{r.reps}</td><td><Badge tone="ok">{r.estimated_1rm} kg</Badge></td></tr>)}</tbody>
        </table></div>
        {!prs.length && <EmptyState title="No strength PRs logged yet" />}
      </Card>
    </div>
  );
}

export function PtAndCheckinsTab({ memberId, ptPackages, checkins }: { memberId: string; ptPackages: Row[]; checkins: Row[] }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [ptOpen, setPtOpen] = useState(false);
  const [title, setTitle] = useState("12-Session Hypertrophy PT");
  const [sessions, setSessions] = useState("12");
  const [price, setPrice] = useState("12000");

  const useSess = useMutation({
    mutationFn: (id: string) => api.post(`/admin/pt-packages/${id}/use-session`, {}),
    onSuccess: () => { toast.ok("PT session used"); void qc.invalidateQueries({ queryKey: ["member", memberId] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  const addPt = useMutation({
    mutationFn: () => api.post("/admin/pt-packages", { user_id: memberId, title, sessions_total: Number(sessions), price: Number(price) }),
    onSuccess: () => { toast.ok("PT package added"); setPtOpen(false); void qc.invalidateQueries({ queryKey: ["member", memberId] }); },
    onError: (e: Error) => toast.err(e.message),
  });

  return (
    <div className="space-y-4">
      <Card>
        <div className="a-bb flex items-center justify-between p-3">
          <h3 className="font-semibold">PT Packages ({ptPackages.length})</h3>
          {can("pt_packages:create") && <Button size="sm" variant="primary" onClick={() => setPtOpen(true)}><Plus size={13} />Add PT Package</Button>}
        </div>
        <div className="a-hscroll"><table className="a-table">
          <thead><tr><th>Package</th><th>Coach</th><th>Sessions</th><th>Price</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>{ptPackages.map((p) => (
            <tr key={p.id}>
              <td>{p.title}</td><td>{p.trainer_name ?? "-"}</td>
              <td>{p.sessions_left} left ({p.sessions_used}/{p.sessions_total})</td>
              <td>{inr(p.price)}</td><td><Badge tone={p.status === "active" ? "ok" : "info"}>{p.status}</Badge></td>
              <td>{p.status === "active" && can("pt_packages:update") && <Button size="sm" onClick={() => useSess.mutate(p.id)} loading={useSess.isPending}><CheckCircle2 size={13} />Use 1</Button>}</td>
            </tr>
          ))}</tbody>
        </table></div>
        {!ptPackages.length && <EmptyState title="No PT packages" />}
      </Card>

      <Card>
        <div className="a-bb p-3"><h3 className="font-semibold">Coach Check-ins ({checkins.length})</h3></div>
        <div className="a-hscroll"><table className="a-table">
          <thead><tr><th>Date</th><th>Weight</th><th>Diet / Gym</th><th>Status</th><th>Coach Feedback</th></tr></thead>
          <tbody>{checkins.map((c) => (
            <tr key={c.id}>
              <td>{fdate(c.checkin_date)}</td><td>{c.weight_kg ? `${c.weight_kg} kg` : "-"}</td>
              <td>{c.adherence_diet ?? "-"}/10 · {c.adherence_training ?? "-"}/10</td>
              <td><Badge tone={c.status === "reviewed" ? "ok" : "warn"}>{c.status}</Badge></td>
              <td className="max-w-xs truncate">{c.coach_feedback ?? c.macro_adjustments ?? "-"}</td>
            </tr>
          ))}</tbody>
        </table></div>
        {!checkins.length && <EmptyState title="No coach check-ins yet" />}
      </Card>

      <Modal open={ptOpen} onClose={() => setPtOpen(false)} title="Add PT Package" footer={<><Button onClick={() => setPtOpen(false)}>Cancel</Button><Button variant="primary" loading={addPt.isPending} onClick={() => addPt.mutate()}>Create</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Title" className="sm:col-span-2"><Input value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Sessions"><Input type="number" value={sessions} onChange={(e) => setSessions(e.target.value)} /></Field>
          <Field label="Price (₹)"><Input type="number" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
        </div>
      </Modal>
    </div>
  );
}
