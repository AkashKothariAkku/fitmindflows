"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Form";

function Result({ children }: { children: React.ReactNode }) {
  return <div role="status" aria-live="polite" className="mt-6 rounded-2xl border border-brand/40 bg-brand/10 p-6">{children}</div>;
}

export function BmiCalculator() {
  const [h, setH] = useState(""); const [w, setW] = useState("");
  const [r, setR] = useState<{ bmi: number; cat: string; tip: string } | null>(null);
  function calc(e: React.FormEvent) {
    e.preventDefault();
    const m = Number(h) / 100, kg = Number(w);
    if (!m || !kg) return;
    const bmi = kg / (m * m);
    const [cat, tip] = bmi < 18.5 ? ["Underweight", "Focus on a small calorie surplus with strength training and enough protein."]
      : bmi < 25 ? ["Healthy weight", "Great range. Keep training consistently and eat balanced meals."]
      : bmi < 30 ? ["Overweight", "A mix of strength training, cardio and a modest calorie deficit works well."]
      : ["Obese", "Start with low-impact activity and a guided plan. A trainer can tailor it to you."];
    setR({ bmi, cat, tip });
  }
  return (
    <form onSubmit={calc} className="max-w-xl">
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Height (cm)" type="number" inputMode="decimal" min={100} max={250} required value={h} onChange={(e) => setH(e.target.value)} placeholder="170" />
        <Input label="Weight (kg)" type="number" inputMode="decimal" min={25} max={300} required value={w} onChange={(e) => setW(e.target.value)} placeholder="70" />
      </div>
      <Button type="submit" size="lg" className="mt-5">Calculate BMI</Button>
      {r && <Result><p className="text-sm text-white/60">Your BMI</p><p className="font-display text-5xl font-bold text-brand">{r.bmi.toFixed(1)}</p><p className="mt-1 font-semibold text-white">{r.cat}</p><p className="mt-2 text-sm text-white/70">{r.tip}</p></Result>}
    </form>
  );
}

export function CalorieCalculator() {
  const [f, setF] = useState({ sex: "male", age: "", h: "", w: "", act: "1.55" });
  const [r, setR] = useState<{ bmr: number; tdee: number } | null>(null);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((s) => ({ ...s, [k]: e.target.value }));
  function calc(e: React.FormEvent) {
    e.preventDefault();
    const bmr = 10 * Number(f.w) + 6.25 * Number(f.h) - 5 * Number(f.age) + (f.sex === "male" ? 5 : -161);
    if (bmr > 0) setR({ bmr, tdee: bmr * Number(f.act) });
  }
  return (
    <form onSubmit={calc} className="max-w-xl">
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label="Sex" value={f.sex} onChange={set("sex")}><option value="male">Male</option><option value="female">Female</option></Select>
        <Input label="Age" type="number" min={14} max={90} required value={f.age} onChange={set("age")} placeholder="28" />
        <Input label="Height (cm)" type="number" min={100} max={250} required value={f.h} onChange={set("h")} placeholder="170" />
        <Input label="Weight (kg)" type="number" min={25} max={300} required value={f.w} onChange={set("w")} placeholder="70" />
      </div>
      <Select label="Activity level" wrapperClassName="mt-4" value={f.act} onChange={set("act")}>
        <option value="1.2">Sedentary (desk job, little exercise)</option><option value="1.375">Light (1-3 workouts/week)</option><option value="1.55">Moderate (3-5 workouts/week)</option><option value="1.725">Very active (6-7 workouts/week)</option>
      </Select>
      <Button type="submit" size="lg" className="mt-5">Calculate calories</Button>
      {r && (
        <Result>
          <p className="text-sm text-white/60">Daily maintenance calories</p><p className="font-display text-5xl font-bold text-brand">{Math.round(r.tdee).toLocaleString("en-IN")} <span className="text-lg text-white/60">kcal</span></p>
          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
            <div><dt className="text-white/60">Fat loss</dt><dd className="font-semibold text-white">{Math.round(r.tdee - 500).toLocaleString("en-IN")} kcal</dd></div>
            <div><dt className="text-white/60">Maintain</dt><dd className="font-semibold text-white">{Math.round(r.tdee).toLocaleString("en-IN")} kcal</dd></div>
            <div><dt className="text-white/60">Muscle gain</dt><dd className="font-semibold text-white">{Math.round(r.tdee + 300).toLocaleString("en-IN")} kcal</dd></div>
          </dl>
          <p className="mt-3 text-xs text-white/60">BMR {Math.round(r.bmr)} kcal (Mifflin-St Jeor). Estimates only; consult a professional for medical advice.</p>
        </Result>
      )}
    </form>
  );
}
