"use client";
import { useState } from "react";
import Link from "next/link";
import { Activity, Apple, ArrowRight, CheckCircle2, Dumbbell, Flame, MapPin, ShieldCheck, Sparkles, Trophy, Users } from "lucide-react";

const HERO_TABS = [
  {
    id: "floor",
    label: "Strength Floor",
    badge: "Jaisinghpura Khor HQ",
    title: "Olympic Racks, Smith & Free Weights",
    desc: "Dumbbells up to 60 kg, dedicated squat & deadlift platforms, cable towers, and cardio zone.",
    stats: [["05:30 – 22:30", "Mon–Sat Hours"], ["19 Plans", "Flexible Tiers"], ["4.9 ★", "212+ Reviews"]],
    href: "/locations/jaisinghpura-khor",
  },
  {
    id: "compliance",
    label: "Workout & Diet",
    badge: "Daily Member App",
    title: "6-Meal Diet & Daily Exercise Checklist",
    desc: "Check in at reception and instantly get your day-wise exercises and 6 meal slots (Morning to Post-Workout).",
    stats: [["6 Meals", "Tracked Daily"], ["Day-Wise", "Body Splits"], ["Live", "Coach Alerts"]],
    href: "/account/coaching",
  },
  {
    id: "coaching",
    label: "PT & BCA",
    badge: "Bodybuilding CRM",
    title: "InBody BCA, Strength PRs & 1:1 Coaching",
    desc: "Track skeletal muscle mass, body fat %, arm/thigh/waist measurements, and weekly macro adjustments.",
    stats: [["e1RM", "PR Tracking"], ["Weekly", "Physique Check-ins"], ["1:1", "Certified Coaches"]],
    href: "/trainers",
  },
];

export function HeroGymSwitcher() {
  const [active, setActive] = useState("floor");
  const cur = HERO_TABS.find((t) => t.id === active) ?? HERO_TABS[0];
  return (
    <div className="studio-card relative overflow-hidden rounded-3xl p-5 sm:p-6">
      <div className="flex flex-wrap gap-1.5 border-b border-white/10 pb-3">
        {HERO_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActive(t.id)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              active === t.id ? "bg-brand text-ink" : "bg-white/5 text-white/70 hover:bg-white/10"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="mt-4 space-y-3">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/15 px-3 py-1 text-xs font-semibold text-brand">
          <Sparkles className="h-3.5 w-3.5" aria-hidden />
          {cur.badge}
        </span>
        <h3 className="font-display text-xl font-bold text-white sm:text-2xl">{cur.title}</h3>
        <p className="text-sm text-white/70">{cur.desc}</p>
        <div className="grid grid-cols-3 gap-2 pt-2">
          {cur.stats.map(([val, lbl]) => (
            <div key={lbl} className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-center">
              <p className="font-display text-sm font-bold text-white sm:text-base">{val}</p>
              <p className="text-[11px] text-white/60">{lbl}</p>
            </div>
          ))}
        </div>
        <Link href={cur.href} className="inline-flex items-center gap-1.5 pt-2 text-sm font-semibold text-brand hover:underline">
          Explore {cur.label} <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
    </div>
  );
}

const SPLITS = [
  { day: "Monday", focus: "Chest + Triceps", exercises: ["Incline 45° Press (4×10)", "Flat Barbell Bench Press (4×8)", "Cable Decline Fly (3×12)", "Pec Deck Fly (3×15)", "Triceps Rope Pushdown (3×12)", "Overhead Extension (3×12)"] },
  { day: "Tuesday", focus: "Back + Biceps", exercises: ["Lat Pulldown Supine + Prone (4×10)", "Seated Rowing Supine Grip (4×10)", "Barbell Shrugs (3×15)", "EZ-Bar Curl (3×10)", "Dumbbell Hammer Curl (3×12)", "Back Extension (3×15)"] },
  { day: "Wednesday", focus: "Legs + Calves", exercises: ["Smith Squats (4×8-10)", "Leg Press (4×12)", "Leg Extension (3×15)", "Leg Curl (3×15)", "Hip Adductor / Abductor (3×15)", "Standing Calf Raises (4×20)"] },
  { day: "Thursday", focus: "Shoulders + Abs", exercises: ["Shoulder Machine Press (4×10)", "Dumbbell Lateral Raises (4×15)", "Rear Delt Fly + Face Pull (3×15)", "Plank Hold (3×60s)", "Russian Twist (3×20)", "Cross Trainer (15 min)"] },
  { day: "Friday", focus: "Hyrox + Functional", exercises: ["Sled Push & Pull", "Kettlebell Swings (4×20)", "Battle Ropes (4×30s)", "Walking Lunges (3×20)", "Incline Treadmill Walk (20 min)"] },
  { day: "Saturday", focus: "Full Body + Conditioning", exercises: ["Compound Supersets", "Weak-Point Hypertrophy", "Weekly BCA & Pose Check-in", "Mobility & Foam Rolling"] },
];

export function TrainingSplitShowcase() {
  const [idx, setIdx] = useState(0);
  const cur = SPLITS[idx];
  return (
    <section className="section soft-grid-bg">
      <div className="container-site">
        <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="eyebrow mb-2">Structured Programming</p>
            <h2 className="display text-3xl text-white sm:text-5xl">Weekly Bodybuilding &amp; Conditioning Split</h2>
            <p className="mt-2 max-w-2xl text-white/70">Every member gets a day-wise workout split and 6-meal nutrition plan synced directly to their portal.</p>
          </div>
          <Link href="/free-trial" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline">
            Get your custom split <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>

        <div className="flex flex-wrap gap-2 pb-5">
          {SPLITS.map((s, i) => (
            <button
              key={s.day}
              type="button"
              onClick={() => setIdx(i)}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                idx === i ? "bg-brand text-ink" : "studio-card text-white/80 hover:border-brand"
              }`}
            >
              {s.day}
            </button>
          ))}
        </div>

        <div className="studio-card grid gap-6 rounded-3xl p-6 lg:grid-cols-[1fr_1.4fr] lg:p-8">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/15 px-3 py-1 text-xs font-semibold text-brand">
              <Dumbbell className="h-3.5 w-3.5" aria-hidden /> {cur.day} Focus
            </span>
            <h3 className="font-display text-2xl font-bold text-white sm:text-3xl">{cur.focus}</h3>
            <p className="text-sm text-white/70">
              Assigned by your FitMindFlows coach in Jaisinghpura Khor. Mark each set complete on your phone after checking in at the desk.
            </p>
            <div className="pt-2">
              <Link href="/account/coaching" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline">
                Open Member Checklist <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          </div>
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {cur.exercises.map((ex) => (
              <li key={ex} className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-3 text-sm font-medium text-white">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-brand" aria-hidden />
                <span>{ex}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

const PILLARS = [
  { icon: Dumbbell, title: "Competition-Grade Floor", desc: "Olympic barbells, Smith machines, plate-loaded stations, and dumbbells up to 60 kg." },
  { icon: Apple, title: "6-Meal Indian Nutrition", desc: "Morning, Afternoon, Evening, Night, Pre & Post-workout tracking tailored to veg & non-veg diets." },
  { icon: Activity, title: "InBody BCA & PR Tracking", desc: "Track skeletal muscle mass, body fat %, tape measurements, and estimated 1RM lifts." },
  { icon: Users, title: "Dedicated Coach Accountability", desc: "Weekly physique check-ins, macro adjustments, and instant missed-workout alerts." },
  { icon: Trophy, title: "Invite & Earn Reward Days", desc: "Refer friends to Jaisinghpura Khor HQ — they get an instant discount and you earn free membership days." },
  { icon: ShieldCheck, title: "Safe, Clean & AC Facility", desc: "24×7 CCTV, clean steam & shower rooms, secure lockers, and ample parking on Nayla Road." },
];

export function GymPillarsGrid() {
  return (
    <section className="section">
      <div className="container-site">
        <div className="mb-10 max-w-2xl">
          <p className="eyebrow mb-2">Why FitMindFlows</p>
          <h2 className="display text-3xl text-white sm:text-5xl">Built for real transformations in Jaipur</h2>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {PILLARS.map((p) => (
            <div key={p.title} className="studio-card studio-card-hover rounded-2xl p-6">
              <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand/15 text-brand">
                <p.icon className="h-5 w-5" aria-hidden />
              </div>
              <h3 className="font-display text-lg font-bold text-white">{p.title}</h3>
              <p className="mt-2 text-sm text-white/70">{p.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

const JOURNEY_STEPS = [
  { step: "Day 01", title: "BCA Scan & Goal Blueprint", desc: "Walk into Jaisinghpura Khor HQ for your InBody body composition scan, injury/PAR-Q check, and custom training + 6-meal diet setup." },
  { step: "Week 01–04", title: "Daily Check-in & Habit Lock-in", desc: "Check in at reception to unlock today's exercise & meal checklist. Coaches track every session and catch missed workouts early." },
  { step: "Week 05–08", title: "Strength PRs & Macro Adjustments", desc: "Log Bench, Squat, and Deadlift PRs with automatic e1RM tracking. Weekly coach check-ins fine-tune your carbs and protein." },
  { step: "Week 12+", title: "Visible Transformation", desc: "Compare Before vs Latest progress photos, muscle mass gains, and body-fat drop — then set your next physique milestone." },
];

export function TransformationJourney() {
  return (
    <section className="section soft-grid-bg">
      <div className="container-site">
        <div className="mb-10 max-w-2xl">
          <p className="eyebrow mb-2">How It Works</p>
          <h2 className="display text-3xl text-white sm:text-5xl">Your 12-Week Transformation Roadmap</h2>
          <p className="mt-2 text-white/70">No guesswork. Every step from Day 1 assessment to visible physique results is tracked inside FitMindFlows.</p>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {JOURNEY_STEPS.map((j) => (
            <div key={j.step} className="studio-card studio-card-hover rounded-2xl p-6">
              <span className="inline-block rounded-full bg-brand/15 px-3 py-1 text-xs font-bold uppercase tracking-wider text-brand">{j.step}</span>
              <h3 className="mt-4 font-display text-lg font-bold text-white">{j.title}</h3>
              <p className="mt-2 text-sm text-white/70">{j.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

const MEAL_SLOTS = [
  { slot: "Morning", time: "07:30 AM", title: "High-Protein Breakfast", sample: "Oats 60g + 6 Egg Whites / Paneer Bhurji + Black Coffee" },
  { slot: "Pre-Workout", time: "45m Before", title: "Energy & Pump Fuel", sample: "1 Banana + Black Coffee / Creatine 5g + Electrolytes" },
  { slot: "Post-Workout", time: "Immediately After", title: "Rapid Recovery", sample: "1 Scoop Whey Isolate + 4 Egg Whites / Soya Chunks" },
  { slot: "Afternoon", time: "01:30 PM", title: "Balanced Indian Lunch", sample: "150g Chicken / 120g Paneer + 2 Multigrain Roti + Salad" },
  { slot: "Evening", time: "05:30 PM", title: "Lean Snack", sample: "Roasted Makhana / Sprouts Chaat + Green Tea" },
  { slot: "Night", time: "09:00 PM", title: "Light Recovery Dinner", sample: "Grilled Fish / Dal + Stir-Fried Veggies + Casein/Curd" },
];

export function NutritionShowcase() {
  return (
    <section className="section">
      <div className="container-site">
        <div className="mb-10 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <p className="eyebrow mb-2">6-Meal Indian Nutrition</p>
            <h2 className="display text-3xl text-white sm:text-5xl">Morning to Night Meal Tracking</h2>
            <p className="mt-2 text-white/70">Built for Indian kitchens — vegetarian, eggitarian, and non-veg options tracked right in your member portal.</p>
          </div>
          <Link href="/tools/calorie-calculator" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline">
            Calculate your macros <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {MEAL_SLOTS.map((m) => (
            <div key={m.slot} className="studio-card studio-card-hover rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <span className="font-display text-base font-bold text-brand">{m.slot}</span>
                <span className="text-xs font-medium text-white/60">{m.time}</span>
              </div>
              <h3 className="mt-2 font-semibold text-white">{m.title}</h3>
              <p className="mt-1.5 text-sm text-white/70">{m.sample}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
