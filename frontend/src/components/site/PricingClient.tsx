"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Check, Minus, TicketPercent } from "lucide-react";
import { Badge } from "@/components/ui/Card";
import { Tabs } from "@/components/ui/Tabs";
import { api, errMsg } from "@/lib/auth";
import { durationLabel, inr, pct } from "@/lib/format";
import type { Plan } from "@/lib/types";

const TYPE_LABEL: Record<string, string> = { gym: "Gym", pt: "Personal training", group: "Group classes", online: "Online", corporate: "Corporate", day_pass: "Day pass" };
const ORDER = ["gym", "pt", "group", "online", "corporate", "day_pass"];
interface Quote { discount: number; final: number; est?: boolean }

export function PricingClient({ plans, branches }: { plans: Plan[]; branches: { id: string; name: string }[] }) {
  const types = useMemo(() => ORDER.filter((t) => plans.some((p) => p.plan_type === t)).concat([...new Set(plans.map((p) => p.plan_type))].filter((t) => !ORDER.includes(t))), [plans]);
  const [type, setType] = useState(types[0]);
  const [dur, setDur] = useState<number | "all">("all");
  const [branch, setBranch] = useState("");
  const [code, setCode] = useState("");
  const [coupon, setCoupon] = useState<{ code: string; type?: string; value: number; refId: string; refQuote: Quote } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const ofType = plans.filter((p) => p.plan_type === type && (!branch || !p.branch_id || p.branch_id === branch));
  const durations = [...new Set(ofType.map((p) => p.duration_days))].sort((a, b) => a - b);
  const shown = ofType.filter((p) => dur === "all" || p.duration_days === dur).sort((a, b) => a.duration_days - b.duration_days || a.price - b.price);

  /**
   * One validation request per submitted code (never per plan, never on render). The API result is exact for the plan it was checked against;
   * for the other visible plans the discount is estimated from the coupon's type/value and is re-validated server-side at checkout.
   */
  async function apply(e: React.FormEvent) {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (!c || busy || coupon?.code === c) return;
    const ref = shown.find((p) => p.is_popular) ?? shown[0];
    if (!ref) return;
    setBusy(true); setMsg(null);
    try {
      const r = await api<Record<string, any>>("/public/coupons/validate", { auth: false, body: { code: c, plan_id: ref.id, amount: ref.price } });
      if (r.valid === false) { setCoupon(null); setMsg({ ok: false, text: r.message || r.detail || "This coupon is not valid." }); return; }
      const exact = Number(r.discount ?? r.discount_amount ?? 0);
      setCoupon({ code: c, type: r.type, value: Number(r.value ?? 0), refId: ref.id, refQuote: { discount: exact, final: Number(r.final_amount ?? r.final ?? ref.price - exact) } });
      setMsg({ ok: true, text: `Coupon ${c} applied. Discounts on other plans are estimates; the final amount is confirmed at checkout.` });
    } catch (x) { setCoupon(null); setMsg({ ok: false, text: errMsg(x) }); }
    finally { setBusy(false); }
  }

  const quoteFor = (p: Plan): Quote | undefined => {
    if (!coupon) return undefined;
    if (p.id === coupon.refId) return coupon.refQuote.discount > 0 ? coupon.refQuote : undefined;
    const est = coupon.type === "percent" ? Math.round((p.price * coupon.value) / 100) : coupon.type === "flat" ? Math.min(coupon.value, p.price) : 0;
    return est > 0 ? { discount: est, final: p.price - est, est: true } : undefined;
  };
  const features = useMemo(() => [...new Set(shown.flatMap((p) => p.features ?? []))], [shown]);
  const checkout = (p: Plan) => `/account/checkout?plan=${p.slug}${branch ? `&branch=${branch}` : ""}${quoteFor(p) ? `&coupon=${coupon?.code}` : ""}`;

  return (
    <div>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <Tabs ariaLabel="Plan type" pills tabs={types.map((t) => ({ id: t, label: TYPE_LABEL[t] ?? t }))} value={type} onChange={(t) => { setType(t); setDur("all"); setCoupon(null); setMsg(null); }} />
        {branches.length > 1 && (
          <label className="flex min-w-0 items-center gap-2 text-sm text-white/70">Branch
            {/* min-w-0 + max-w-full: a native <select> otherwise sizes to its longest <option> text (a long branch name) and can push past a narrow viewport. */}
            <select value={branch} onChange={(e) => setBranch(e.target.value)} className="field h-10 w-auto min-w-0 max-w-full rounded-full py-0 [&>option]:text-ink"><option value="">All branches</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          </label>
        )}
      </div>

      {durations.length > 1 && (
        <div className="no-scrollbar mt-5 flex max-w-full gap-0.5 overflow-x-auto rounded-full border border-white/15 p-1" role="group" aria-label="Plan duration">
          {(["all", ...durations] as (number | "all")[]).map((d) => (
            <button key={d} type="button" aria-pressed={dur === d} onClick={() => setDur(d)} className={`shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-semibold transition ${dur === d ? "bg-brand text-ink" : "text-white/70 hover:text-white"}`}>{d === "all" ? "All" : durationLabel(d)}</button>
          ))}
        </div>
      )}

      <form onSubmit={apply} className="mt-6 flex max-w-md gap-2">
        <div className="relative flex-1"><TicketPercent className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand" aria-hidden />
          <label htmlFor="coupon" className="sr-only">Coupon code</label>
          <input id="coupon" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Have a coupon code?" className="field h-11 rounded-full pl-10 uppercase placeholder:normal-case" /></div>
        <button type="submit" disabled={busy} className="h-11 rounded-full border border-brand px-5 text-sm font-semibold text-brand hover:bg-brand hover:text-ink disabled:opacity-50">{busy ? "Checking" : "Apply"}</button>
      </form>
      {msg && <p role="status" className={`mt-2 text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.text}</p>}

      <div className="mt-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {shown.map((p) => {
          const q = quoteFor(p); const off = pct(p.mrp, p.price); const monthly = p.duration_days >= 60 ? Math.round((q?.final ?? p.price) / (p.duration_days / 30)) : 0;
          return (
            <div key={p.id} className={`relative flex flex-col rounded-2xl border p-6 ${p.is_popular ? "border-brand bg-brand/[0.07]" : "border-white/10 bg-white/[0.04]"}`}>
              {p.is_popular && <Badge tone="solid" className="absolute -top-3 left-6">Most popular</Badge>}
              <h3 className="font-display text-xl font-bold text-white">{p.name}</h3>
              <p className="mt-1 text-sm text-white/60">{durationLabel(p.duration_days)}{p.sessions_included ? ` · ${p.sessions_included} sessions` : ""}</p>
              <p className="mt-5 flex flex-wrap items-end gap-x-2"><span className="font-display text-4xl font-bold text-white">{inr(q?.final ?? p.price)}</span>
                {(q || (p.mrp && p.mrp > p.price)) && <span className="pb-1 text-sm text-white/60 line-through">{inr(q ? p.price : p.mrp)}</span>}</p>
              <div className="mt-2 flex flex-wrap gap-2">{off > 0 && !q && <Badge tone="success">Save {off}%</Badge>}{q && <Badge tone="success">Coupon saves {q.est ? "about " : ""}{inr(q.discount)}</Badge>}{monthly > 0 && <Badge>{inr(monthly)}/mo</Badge>}</div>
              {p.description && <p className="mt-3 text-sm text-white/60">{p.description}</p>}
              <ul className="mt-5 flex-1 space-y-2 text-sm text-white/80">{(p.features ?? []).slice(0, 6).map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />{f}</li>)}</ul>
              <p className="mt-4 text-xs text-white/60">{p.gst_percent ? `+${p.gst_percent}% GST as applicable` : "Inclusive of taxes"}</p>
              <Link href={checkout(p)} className="mt-4 inline-flex h-11 items-center justify-center rounded-full bg-brand px-6 text-sm font-semibold text-ink hover:bg-brand-400">Buy now</Link>
            </div>
          );
        })}
        {shown.length === 0 && <p className="col-span-full text-white/60">No plans match these filters.</p>}
      </div>

      {shown.length > 1 && features.length > 0 && (
        <div className="mt-14">
          <h3 className="mb-4 font-display text-2xl font-bold uppercase text-white">Compare plans</h3>
          <div className="overflow-x-auto rounded-2xl border border-white/10">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <caption className="sr-only">Feature comparison of {TYPE_LABEL[type] ?? type} plans</caption>
              <thead className="bg-white/5"><tr><th scope="col" className="p-4 font-semibold text-white/60">Feature</th>{shown.slice(0, 5).map((p) => <th scope="col" key={p.id} className="p-4 font-display font-bold text-white">{p.name}<span className="block text-xs font-normal text-white/60">{inr(p.price)}</span></th>)}</tr></thead>
              <tbody className="divide-y divide-white/10">
                {features.map((f) => <tr key={f}><th scope="row" className="p-4 font-normal text-white/80">{f}</th>{shown.slice(0, 5).map((p) => <td key={p.id} className="p-4">{p.features?.includes(f) ? <Check className="h-4 w-4 text-brand" aria-label="Included" /> : <Minus className="h-4 w-4 text-white/40" aria-label="Not included" />}</td>)}</tr>)}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
