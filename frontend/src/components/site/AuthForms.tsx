"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Gift } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Form";
import { api, clearReferralCode, errMsg, fetchMe, getReferralCode, landingFor, saveReferralCode, setTokens, syncSessionMarker, type AuthResult } from "@/lib/auth";
import type { ReferralPublic } from "@/lib/types";
import { GoogleButton } from "./GoogleButton";

const nextParam = () => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("next"));
async function finish(router: ReturnType<typeof useRouter>, r: AuthResult) {
  setTokens(r);
  let user = r.user;
  if (!user) { try { user = await fetchMe(); } catch { /* ignore */ } }
  router.replace(landingFor(user, nextParam()));
}
const Err = ({ msg }: { msg: string }) => (msg ? <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-400">{msg}</p> : null);
const phoneRe = /^(\+?91[\s-]?)?[6-9]\d{9}$/;

/* ---- login ---- */
const loginSchema = z.object({ email: z.string().email("Enter a valid email"), password: z.string().min(1, "Enter your password") });
export function LoginForm() {
  const router = useRouter();
  const [err, setErr] = useState("");
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });
  // A stored session that pre-dates the fmf_session marker cookie: restore the marker and continue to where the user was headed.
  useEffect(() => { const n = nextParam(); if (n && syncSessionMarker()) router.replace(landingFor(undefined, n)); }, [router]);
  const submit = handleSubmit(async (v) => {
    setErr("");
    try { await finish(router, await api<AuthResult>("/auth/login", { auth: false, body: v })); } catch (e) { setErr(errMsg(e, "Could not sign in.")); }
  });
  return (
    <>
    <form onSubmit={submit} noValidate className="grid gap-4">
      <Input label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register("email")} />
      <Input label="Password" type="password" autoComplete="current-password" error={errors.password?.message} {...register("password")} />
      <Err msg={err} />
      <Button type="submit" size="lg" loading={isSubmitting} full>Sign in</Button>
      <div className="-mx-1 flex justify-between text-sm"><Link href="/forgot-password" className="rounded px-1 py-2 text-white/60 hover:text-brand">Forgot password?</Link><Link href="/otp" className="rounded px-1 py-2 text-brand hover:underline">Sign in with OTP</Link></div>
    </form>
    <GoogleButton />
    </>
  );
}

/* ---- referral banner (shown above the signup form when a ?ref= code is live) ---- */
/** Persists `?ref=` (or a code saved on an earlier visit) and shows who invited the visitor. Hides itself entirely
 *  if there is no code, the code is invalid, or `GET /public/referral/{code}` isn't deployed yet (404) — degrades gracefully. */
export function ReferralBanner({ urlCode }: { urlCode?: string }) {
  const [info, setInfo] = useState<ReferralPublic | null>(null);
  useEffect(() => {
    if (urlCode) saveReferralCode(urlCode);
    const code = urlCode || getReferralCode();
    if (!code) return;
    let live = true;
    api<ReferralPublic>(`/public/referral/${encodeURIComponent(code)}`, { auth: false }).then((r) => { if (live) setInfo(r); }).catch(() => { /* endpoint missing or code invalid: stay hidden */ });
    return () => { live = false; };
  }, [urlCode]);
  if (!info?.valid) return null;
  const pct = info.referee_discount_percent;
  return (
    <div role="status" className="mb-6 flex items-start gap-3 rounded-xl border border-brand/30 bg-brand/10 p-4 text-sm text-white/90">
      <Gift className="mt-0.5 h-5 w-5 shrink-0 text-brand" aria-hidden />
      <p>You were invited by <b className="text-white">{info.referrer_first_name || "a friend"}</b>{pct ? <> — get <b className="text-brand">{pct}% off</b> your first membership</> : null}.</p>
    </div>
  );
}

/* ---- signup ---- */
const signupSchema = z.object({
  full_name: z.string().trim().min(2, "Enter your name"), email: z.string().email("Enter a valid email"),
  phone: z.string().regex(phoneRe, "Enter a valid 10-digit mobile number"), password: z.string().min(8, "At least 8 characters"),
  terms: z.literal(true, { error: "Please accept the terms" }),
});
export function SignupForm({ refCode }: { refCode?: string }) {
  const router = useRouter();
  const [err, setErr] = useState("");
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof signupSchema>>({ resolver: zodResolver(signupSchema) });
  useEffect(() => { if (refCode) saveReferralCode(refCode); }, [refCode]);
  const submit = handleSubmit(async ({ terms: _t, ...v }) => {
    setErr("");
    const referral_code = refCode || getReferralCode() || undefined;
    const body = referral_code ? { ...v, referral_code } : v;
    try {
      const r = await api<AuthResult>("/auth/signup", { auth: false, body });
      clearReferralCode();
      if (r?.access_token) await finish(router, r);
      else await finish(router, await api<AuthResult>("/auth/login", { auth: false, body: { email: v.email, password: v.password } }));
    } catch (e) { setErr(errMsg(e, "Could not create your account.")); }
  });
  return (
    <>
    <ReferralBanner urlCode={refCode} />
    <form onSubmit={submit} noValidate className="grid gap-4">
      <Input label="Full name" autoComplete="name" error={errors.full_name?.message} {...register("full_name")} />
      <Input label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register("email")} />
      <Input label="Mobile" type="tel" autoComplete="tel" error={errors.phone?.message} {...register("phone")} />
      <Input label="Password" type="password" autoComplete="new-password" hint="Minimum 8 characters" error={errors.password?.message} {...register("password")} />
      {/* The whole <label> (checkbox + text) is one native click target, so the visible ~18px box below is not the only tap area. */}
      <label className="-my-1 flex items-start gap-2 py-1 text-sm text-white/70"><input type="checkbox" className="mt-0.5 h-[18px] w-[18px] accent-[#f99c00]" {...register("terms")} />
        <span>I agree to the <Link className="text-brand underline" href="/terms">terms</Link> and <Link className="text-brand underline" href="/privacy">privacy policy</Link>.</span></label>
      {errors.terms && <p role="alert" className="-mt-2 text-xs text-red-400">{errors.terms.message}</p>}
      <Err msg={err} />
      <Button type="submit" size="lg" loading={isSubmitting} full>Create account</Button>
    </form>
    <GoogleButton label="signup_with" />
    </>
  );
}

/* ---- forgot ---- */
export function ForgotForm() {
  const [email, setEmail] = useState(""); const [state, setState] = useState<"idle" | "busy" | "ok">("idle"); const [err, setErr] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setState("busy"); setErr("");
    try { await api("/auth/forgot-password", { auth: false, body: { email } }); setState("ok"); } catch (x) { setErr(errMsg(x)); setState("idle"); }
  }
  if (state === "ok") return <p role="status" className="rounded-lg bg-emerald-500/10 p-4 text-sm text-emerald-400">If an account exists for {email}, a reset link is on its way. Check your inbox.</p>;
  return (
    <form onSubmit={submit} className="grid gap-4">
      <Input label="Email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <Err msg={err} /><Button type="submit" size="lg" loading={state === "busy"} full>Send reset link</Button>
    </form>
  );
}

/* ---- reset ---- */
export function ResetForm() {
  const router = useRouter();
  const [token, setToken] = useState(""); const [pw, setPw] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [ok, setOk] = useState(false);
  useEffect(() => setToken(new URLSearchParams(window.location.search).get("token") ?? ""), []);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr("");
    if (pw.length < 8) { setErr("Password must be at least 8 characters."); return; }
    setBusy(true);
    try { await api("/auth/reset-password", { auth: false, body: { token, password: pw, new_password: pw } }); setOk(true); setTimeout(() => router.replace("/login"), 1500); } catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  }
  if (ok) return <p role="status" className="rounded-lg bg-emerald-500/10 p-4 text-sm text-emerald-400">Password updated. Redirecting to sign in...</p>;
  return (
    <form onSubmit={submit} className="grid gap-4">
      {!token && <p role="alert" className="text-sm text-red-400">This reset link is missing its token. Request a new one.</p>}
      <Input label="New password" type="password" autoComplete="new-password" required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} />
      <Err msg={err} /><Button type="submit" size="lg" loading={busy} disabled={!token} full>Update password</Button>
    </form>
  );
}

/* ---- OTP ---- */
export function OtpForm() {
  const router = useRouter();
  const [phone, setPhone] = useState(""); const [otp, setOtp] = useState(""); const [sent, setSent] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [wait, setWait] = useState(0);
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait((w) => w - 1), 1000); return () => clearTimeout(t); }, [wait]);
  async function send(e?: React.FormEvent) {
    e?.preventDefault(); setErr("");
    if (!phoneRe.test(phone)) { setErr("Enter a valid 10-digit mobile number."); return; }
    setBusy(true);
    try { await api("/auth/otp/request", { auth: false, body: { phone } }); setSent(true); setWait(30); } catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try { await finish(router, await api<AuthResult>("/auth/otp/verify", { auth: false, body: { phone, otp, code: otp } })); } catch (x) { setErr(errMsg(x, "Invalid or expired OTP.")); } finally { setBusy(false); }
  }
  return !sent ? (
    <form onSubmit={send} className="grid gap-4">
      <Input label="Mobile number" type="tel" autoComplete="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" />
      <Err msg={err} /><Button type="submit" size="lg" loading={busy} full>Send OTP</Button>
    </form>
  ) : (
    <form onSubmit={verify} className="grid gap-4">
      <Input label={`Enter the 6-digit OTP sent to ${phone}`} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} className="text-center text-2xl tracking-[0.5em]" />
      <Err msg={err} /><Button type="submit" size="lg" loading={busy} disabled={otp.length < 4} full>Verify &amp; sign in</Button>
      <button type="button" disabled={wait > 0} onClick={() => send()} className="rounded px-1 py-2 text-sm text-white/60 hover:text-brand disabled:opacity-50">{wait > 0 ? `Resend OTP in ${wait}s` : "Resend OTP"}</button>
    </form>
  );
}
