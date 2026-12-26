"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/Card";
import { Button, buttonClass } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { toList } from "@/lib/api";
import { api, errMsg } from "@/lib/auth";
import { daysBetween, durationLabel, fmtDate, inr } from "@/lib/format";
import type { Branch, Plan, Subscription } from "@/lib/types";
import { EmptyState } from "@/components/ui/Card";
import { Loading, PageTitle, Panel, statusTone, useList } from "./kit";

export function MembershipView() {
  const subs = useList<Subscription>("/me/subscriptions");
  const qc = useQueryClient(); const { toast } = useToast();
  const [ok, setOk] = useState(false);
  useEffect(() => setOk(new URLSearchParams(window.location.search).has("success")), []);
  const freeze = useMutation({
    mutationFn: (id: string) => api(`/me/subscriptions/${id}/freeze`, { body: { days: 7 } }),
    onSuccess: () => { toast("Membership frozen for 7 days."); void qc.invalidateQueries({ queryKey: ["list", "/me/subscriptions"] }); },
    onError: (e) => toast(errMsg(e), "error"),
  });
  return (
    <>
      <PageTitle title="Membership" sub="Your plans, renewals and freezes." action={<Link href="/account/checkout" className={buttonClass({ size: "sm" })}>Buy / renew</Link>} />
      {ok && <p role="status" className="mb-5 rounded-xl bg-emerald-500/10 p-4 text-sm text-emerald-400">Payment successful. Your membership is now active.</p>}
      {subs.isLoading ? <Loading /> : (subs.data ?? []).length === 0 ? <EmptyState title="No memberships yet" body="Pick a plan to get started with FitMindFlows."><Link href="/memberships" className={buttonClass({ size: "sm" })}>View plans</Link></EmptyState> : (
        <div className="space-y-4">{subs.data!.map((s) => {
          const left = Math.max(0, daysBetween(new Date(), s.end_date));
          return (
            <Panel key={s.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h2 className="font-display text-xl font-bold text-white">{s.plan?.name ?? s.plan_name}</h2><p className="text-sm text-white/60">{s.branch?.name} · {fmtDate(s.start_date)} to {fmtDate(s.end_date)}</p></div>
                <Badge tone={statusTone(s.status)} className="capitalize">{s.status}</Badge>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-white/70">
                {s.status === "active" && <span><b className="text-white">{left}</b> days left</span>}{s.freeze_days_used ? <span>{s.freeze_days_used} freeze days used</span> : null}{s.amount_paid ? <span>Paid {inr(s.amount_paid)}</span> : null}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href={`/account/checkout${s.plan?.slug ? `?plan=${s.plan.slug}` : ""}`} className={buttonClass({ size: "sm" })}>Renew</Link>
                {s.status === "active" && <Button size="sm" variant="outline" loading={freeze.isPending} onClick={() => freeze.mutate(s.id)}>Freeze 7 days</Button>}
              </div>
            </Panel>
          );
        })}</div>
      )}
    </>
  );
}

declare global { interface Window { Razorpay?: new (o: Record<string, unknown>) => { open: () => void; on: (e: string, cb: (r: unknown) => void) => void } } }
function loadRazorpay(): Promise<boolean> {
  return new Promise((res) => {
    if (window.Razorpay) return res(true);
    const s = document.createElement("script"); s.src = "https://checkout.razorpay.com/v1/checkout.js"; s.async = true;
    s.onload = () => res(true); s.onerror = () => res(false); document.body.appendChild(s);
  });
}
/** `referral_discount` is applied server-side (member signed up via a referral link and hasn't redeemed it yet); it only
 *  becomes known once the order is created, so it appears in the summary right before payment, not as a pre-quote. */
interface Order { order_id?: string; id?: string; amount?: number; currency?: string; key_id?: string; key?: string; mock?: boolean; payment_id?: string; subscription_id?: string; referral_discount?: number }

export function CheckoutView() {
  const router = useRouter(); const { toast } = useToast();
  const [plans, setPlans] = useState<Plan[]>([]); const [branches, setBranches] = useState<Branch[]>([]);
  const [planId, setPlanId] = useState(""); const [branchId, setBranchId] = useState("");
  const [code, setCode] = useState(""); const [quote, setQuote] = useState<{ code: string; discount: number; final: number } | null>(null);
  const [refDiscount, setRefDiscount] = useState(0);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(""); const [err, setErr] = useState("");

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    void (async () => {
      const [p, b] = await Promise.all([api("/public/plans", { auth: false }).then(toList<Plan>).catch(() => []), api("/public/branches", { auth: false }).then(toList<Branch>).catch(() => [])]);
      setPlans(p); setBranches(b);
      const want = p.find((x) => x.slug === sp.get("plan")) ?? p.find((x) => x.is_popular) ?? p[0];
      setPlanId(want?.id ?? ""); setBranchId(sp.get("branch") || b[0]?.id || "");
      const c = sp.get("coupon"); if (c) setCode(c);
    })();
  }, []);
  const plan = useMemo(() => plans.find((p) => p.id === planId), [plans, planId]);
  useEffect(() => { setQuote(null); setRefDiscount(0); }, [planId]);
  const base = plan?.price ?? 0; const gst = plan?.gst_percent ? Math.round(((quote?.final ?? base) * plan.gst_percent) / 100) : 0;
  const total = Math.max(0, (quote?.final ?? base) + gst - refDiscount);

  async function applyCoupon() {
    if (!plan || !code.trim()) return; setErr("");
    try {
      const r = await api<Record<string, any>>("/public/coupons/validate", { auth: false, body: { code: code.trim(), plan_id: plan.id, amount: plan.price } });
      if (r.valid === false) throw new Error(r.message || "Invalid coupon");
      const discount = Number(r.discount ?? r.discount_amount ?? 0);
      setQuote({ code: code.trim().toUpperCase(), discount, final: Number(r.final_amount ?? r.final ?? r.total ?? plan.price - discount) }); toast("Coupon applied");
    } catch (e) { setQuote(null); setErr(errMsg(e, "Invalid coupon")); }
  }

  async function verify(payload: Record<string, unknown>) {
    await api("/me/checkout/verify", { body: payload });
    router.replace("/account/membership?success=1");
  }
  async function pay() {
    if (!plan) return; setBusy(true); setErr(""); setMsg("");
    try {
      const o = await api<Order & { cash_mode?: boolean; invoice_no?: string }>("/me/checkout", { body: { plan_id: plan.id, branch_id: branchId || undefined, coupon: quote?.code } });
      if (o.referral_discount) setRefDiscount(o.referral_discount);
      if (o.cash_mode) {
        setMsg(`Booking reserved! Pay ${inr(total)} cash at Jaisinghpura Khor reception (Ref: ${o.invoice_no ?? ""}).`);
        toast("Cash booking reserved - pay at reception");
        setBusy(false);
        return;
      }
      const orderId = o.order_id ?? o.id; const key = o.key_id ?? o.key;
      if (o.mock || !key) { // DEV / mock mode: the API has no Razorpay keys, so we simulate a successful payment
        setMsg("Test mode: no payment gateway configured, simulating payment...");
        await verify({ razorpay_order_id: orderId, razorpay_payment_id: `pay_mock_${Date.now()}`, razorpay_signature: "mock_signature", payment_id: o.payment_id, mock: true });
        return;
      }
      if (!(await loadRazorpay()) || !window.Razorpay) throw new Error("Could not load the payment window. Check your connection.");
      const rz = new window.Razorpay({
        key, amount: o.amount, currency: o.currency ?? "INR", order_id: orderId, name: "FitMindFlows", description: plan.name, theme: { color: "#f99c00" },
        handler: (r: Record<string, string>) => { void verify({ ...r, payment_id: o.payment_id }).catch((e) => { setErr(errMsg(e)); setBusy(false); }); },
        modal: { ondismiss: () => setBusy(false) },
      });
      rz.on("payment.failed", () => { setErr("Payment failed. Please try again."); setBusy(false); });
      rz.open();
    } catch (e) { setErr(errMsg(e)); setBusy(false); }
  }

  return (
    <>
      <PageTitle title="Checkout" sub="Reserve your plan and pay cash at Jaisinghpura Khor reception (online gateway ready when enabled)." />
      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Panel title="Choose your plan">
          <div className="grid gap-3">{plans.map((p) => (
            <label key={p.id} className={`flex cursor-pointer items-center justify-between gap-4 rounded-xl border p-4 ${planId === p.id ? "border-brand bg-brand/10" : "border-white/10 hover:border-white/30"}`}>
              <span className="flex items-center gap-3"><input type="radio" name="plan" checked={planId === p.id} onChange={() => setPlanId(p.id)} className="accent-[#f99c00]" /><span><span className="block font-semibold text-white">{p.name}</span><span className="text-xs text-white/60">{durationLabel(p.duration_days)}</span></span></span>
              <span className="font-display text-lg font-bold text-white">{inr(p.price)}</span>
            </label>))}
            {plans.length === 0 && <p className="text-sm text-white/60">Loading plans...</p>}</div>
          {branches.length > 0 && <label className="mt-5 block text-xs font-semibold uppercase tracking-wider text-white/70">Home branch<select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="field mt-1.5 [&>option]:text-ink">{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
        </Panel>
        <Panel title="Summary" className="h-fit">
          {plan && (<dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-white/60">{plan.name}</dt><dd className="text-white">{inr(plan.price)}</dd></div>
            {quote && <div className="flex justify-between text-emerald-400"><dt>Coupon {quote.code}</dt><dd>- {inr(quote.discount)}</dd></div>}
            {refDiscount > 0 && <div className="flex justify-between text-emerald-400"><dt>Referral discount</dt><dd>- {inr(refDiscount)}</dd></div>}
            {gst > 0 && <div className="flex justify-between"><dt className="text-white/60">GST ({plan.gst_percent}%)</dt><dd className="text-white">{inr(gst)}</dd></div>}
            <div className="flex justify-between border-t border-white/10 pt-3 text-base font-bold"><dt className="text-white">Total</dt><dd className="text-brand">{inr(total)}</dd></div>
          </dl>)}
          <div className="mt-4 flex gap-2"><label htmlFor="cc" className="sr-only">Coupon code</label><input id="cc" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Coupon code" className="field h-10 flex-1 uppercase placeholder:normal-case" /><Button size="sm" variant="outline" onClick={applyCoupon}>Apply</Button></div>
          {err && <p role="alert" className="mt-3 text-sm text-red-400">{err}</p>}{msg && <p role="status" className="mt-3 text-sm text-brand">{msg}</p>}
          <Button size="lg" full className="mt-5" loading={busy} disabled={!plan} onClick={pay}>Pay {inr(total)}</Button>
          <p className="mt-3 text-center text-xs text-white/60">UPI, cards, netbanking and wallets accepted.</p>
        </Panel>
      </div>
    </>
  );
}
