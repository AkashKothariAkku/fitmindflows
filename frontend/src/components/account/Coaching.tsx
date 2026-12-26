"use client";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Dumbbell, Flame, Send } from "lucide-react";
import { Badge } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { api } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { Loading, Muted, PageTitle, Panel, useGet } from "./kit";

interface CrmMe {
  crm_profile?: {
    goal?: string;
    experience_level?: string;
    training_split?: string;
    target_weight_kg?: number;
    target_body_fat?: number;
    assigned_trainer_name?: string;
    supplement_stack?: string;
  } | null;
  pt_packages: Array<{ id: string; title: string; trainer_name?: string; sessions_total: number; sessions_used: number; sessions_left: number; status: string }>;
  checkins: Array<{ id: string; checkin_date: string; weight_kg?: number; adherence_diet?: number; adherence_training?: number; status: string; coach_feedback?: string; macro_adjustments?: string }>;
  prs: Array<{ id: string; exercise: string; weight_kg: number; reps: number; estimated_1rm?: number; recorded_at: string }>;
}

interface DailyItem { id: string; kind: string; slot: string; item_title: string; status: string }
interface DailyChecklist { date: string; checked_in_today: boolean; pending_count: number; exercises: DailyItem[]; diets: DailyItem[] }

export function CoachingView() {
  const qc = useQueryClient();
  const q = useGet<CrmMe>("/me/crm");
  const chk = useGet<DailyChecklist>("/me/daily-checklist");
  const [weight, setWeight] = useState("");
  const [diet, setDiet] = useState("9");
  const [gym, setGym] = useState("9");
  const [sleep, setSleep] = useState("7.5");
  const [notes, setNotes] = useState("");
  const [msg, setMsg] = useState("");

  const [ex, setEx] = useState("Bench Press");
  const [prKg, setPrKg] = useState("");
  const [reps, setReps] = useState("1");

  const sendCheckin = useMutation({
    mutationFn: () => api("/me/checkins", {
      method: "POST",
      body: JSON.stringify({
        weight_kg: weight ? Number(weight) : undefined,
        adherence_diet: Number(diet),
        adherence_training: Number(gym),
        sleep_hours: sleep ? Number(sleep) : undefined,
        client_notes: notes || undefined,
      }),
    }),
    onSuccess: () => {
      setWeight(""); setNotes(""); setMsg("Weekly check-in submitted!");
      void qc.invalidateQueries({ queryKey: ["get", "/me/crm"] });
    },
  });

  const addPr = useMutation({
    mutationFn: () => api("/me/prs", {
      method: "POST",
      body: JSON.stringify({ exercise: ex, weight_kg: Number(prKg), reps: Number(reps || 1) }),
    }),
    onSuccess: () => {
      setPrKg(""); setMsg("Strength PR logged!");
      void qc.invalidateQueries({ queryKey: ["get", "/me/crm"] });
    },
  });

  const toggleItem = useMutation({
    mutationFn: (itemId: string) => api(`/me/daily-checklist/${itemId}/toggle`, { method: "POST", body: JSON.stringify({}) }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["get", "/me/daily-checklist"] }); },
  });

  const d = q.data;
  const prof = d?.crm_profile;
  const dc = chk.data;

  return (
    <>
      <PageTitle title="Coaching & PRs" sub="Daily workout & 6-meal diet checklist, weekly physique check-ins, and strength PRs." />
      {dc && dc.pending_count > 0 && (
        <div className="mb-5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-3 text-sm text-amber-200">
          <strong>{dc.checked_in_today ? "Attendance marked!" : "Today's Plan Ready:"}</strong> You have <strong>{dc.pending_count}</strong> exercise/diet items pending today — mark each one done as you complete it!
        </div>
      )}
      {dc && (
        <div className="mb-5 grid gap-5 lg:grid-cols-2">
          <Panel title={`Today's Exercises (${dc.exercises.filter((x) => x.status === "completed").length}/${dc.exercises.length})`}>
            <ul className="space-y-2 text-sm">
              {dc.exercises.map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => toggleItem.mutate(item.id)} className={`flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-left transition ${item.status === "completed" ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200 line-through" : "border-white/10 bg-white/5 text-white hover:border-brand"}`}>
                    <span>{item.item_title}</span>
                    <Badge tone={item.status === "completed" ? "success" : "brand"}>{item.status === "completed" ? "Done" : "Mark Done"}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title={`Today's 6-Meal Diet (${dc.diets.filter((x) => x.status === "completed").length}/${dc.diets.length})`}>
            <ul className="space-y-2 text-sm">
              {dc.diets.map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => toggleItem.mutate(item.id)} className={`flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-left transition ${item.status === "completed" ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200 line-through" : "border-white/10 bg-white/5 text-white hover:border-brand"}`}>
                    <span><strong className="mr-2 uppercase text-brand">{item.slot.replace("_", " ")}</strong>{item.item_title}</span>
                    <Badge tone={item.status === "completed" ? "success" : "brand"}>{item.status === "completed" ? "Done" : "Mark Done"}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      )}
      {msg && <div className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-300">{msg}</div>}
      {q.isLoading ? <Loading rows={3} /> : (
        <div className="grid gap-5 lg:grid-cols-2">
          <Panel title="My Physique Profile & Coach">
            {prof ? (
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><Muted>Goal</Muted><p className="mt-0.5 font-semibold capitalize text-white">{prof.goal?.replace("_", " ") ?? "-"}</p></div>
                <div><Muted>Coach</Muted><p className="mt-0.5 font-semibold text-white">{prof.assigned_trainer_name ?? "Unassigned"}</p></div>
                <div><Muted>Split</Muted><p className="mt-0.5 text-white">{prof.training_split ?? "-"}</p></div>
                <div><Muted>Targets</Muted><p className="mt-0.5 text-white">{prof.target_weight_kg ? `${prof.target_weight_kg} kg` : "-"} {prof.target_body_fat ? `· ${prof.target_body_fat}% BF` : ""}</p></div>
                {prof.supplement_stack && <div className="col-span-2"><Muted>Supplements</Muted><p className="mt-0.5 text-white/80">{prof.supplement_stack}</p></div>}
              </div>
            ) : <Muted>Your coach has not set up your physique profile yet.</Muted>}
          </Panel>

          <Panel title="PT Packages">
            {d?.pt_packages?.length ? (
              <ul className="divide-y divide-white/10 text-sm">
                {d.pt_packages.map((p) => (
                  <li key={p.id} className="flex items-center justify-between py-2.5">
                    <div><p className="font-semibold text-white">{p.title}</p><Muted>{p.trainer_name ?? "Coach"}</Muted></div>
                    <Badge tone={p.status === "active" ? "success" : "neutral"}>{p.sessions_left} / {p.sessions_total} left</Badge>
                  </li>
                ))}
              </ul>
            ) : <Muted>No PT packages yet.</Muted>}
          </Panel>

          <Panel title="Submit Weekly Check-in">
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); sendCheckin.mutate(); }}>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <label className="text-xs text-white/60">Weight (kg)<input type="number" step="0.1" value={weight} onChange={(e) => setWeight(e.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white" /></label>
                <label className="text-xs text-white/60">Diet (1-10)<input type="number" min="1" max="10" value={diet} onChange={(e) => setDiet(e.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white" /></label>
                <label className="text-xs text-white/60">Training (1-10)<input type="number" min="1" max="10" value={gym} onChange={(e) => setGym(e.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white" /></label>
                <label className="text-xs text-white/60">Sleep (hrs)<input type="number" step="0.5" value={sleep} onChange={(e) => setSleep(e.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white" /></label>
              </div>
              <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="How did pumps, energy, and recovery feel this week?" className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white" />
              <Button type="submit" size="sm" disabled={sendCheckin.isPending}><Send className="mr-1.5 h-3.5 w-3.5" />Submit Check-in</Button>
            </form>
            {d?.checkins?.length ? (
              <div className="mt-4 space-y-2 border-t border-white/10 pt-3 text-sm">
                {d.checkins.slice(0, 4).map((c) => (
                  <div key={c.id} className="rounded-lg bg-white/5 p-3">
                    <div className="flex items-center justify-between"><span className="font-medium text-white">{fmtDate(c.checkin_date)} · {c.weight_kg ?? "-"} kg</span><Badge tone={c.status === "reviewed" ? "success" : "brand"}>{c.status}</Badge></div>
                    {c.coach_feedback && <p className="mt-1 text-white/80">Coach: {c.coach_feedback}</p>}
                    {c.macro_adjustments && <p className="mt-0.5 text-brand">Macros: {c.macro_adjustments}</p>}
                  </div>
                ))}
              </div>
            ) : null}
          </Panel>

          <Panel title="Strength PRs">
            <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (prKg) addPr.mutate(); }}>
              <input value={ex} onChange={(e) => setEx(e.target.value)} placeholder="Exercise" className="min-w-[140px] flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white" />
              <input type="number" step="0.5" value={prKg} onChange={(e) => setPrKg(e.target.value)} placeholder="kg" className="w-20 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white" />
              <input type="number" min="1" value={reps} onChange={(e) => setReps(e.target.value)} placeholder="reps" className="w-20 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white" />
              <Button type="submit" size="sm" disabled={!prKg || addPr.isPending}><Dumbbell className="mr-1.5 h-3.5 w-3.5" />Log</Button>
            </form>
            <div className="mt-4 space-y-2 text-sm">
              {d?.prs?.length ? d.prs.slice(0, 8).map((r) => (
                <div key={r.id} className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2">
                  <div><span className="font-semibold text-white">{r.exercise}</span> <Muted>· {fmtDate(r.recorded_at)}</Muted></div>
                  <div className="flex items-center gap-2"><span className="text-white/80">{r.weight_kg}kg × {r.reps}</span><Badge tone="success"><Flame className="mr-1 inline h-3 w-3" />e1RM {r.estimated_1rm}kg</Badge></div>
                </div>
              )) : <Muted>No strength PRs logged yet.</Muted>}
            </div>
          </Panel>
        </div>
      )}
    </>
  );
}
