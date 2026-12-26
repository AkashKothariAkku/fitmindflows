"use client";
import { Suspense, useEffect, useState } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff, Lock } from "lucide-react";
import { landingFor, useAuth } from "@/lib/admin/auth";
import { Button, Field, Input } from "@/components/admin/ui";
import { useTheme } from "@/components/admin/Providers";

function LoginForm() {
  const { login, user, role, permissions, loading } = useAuth();
  const { theme } = useTheme();
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!loading && user) {
      if (role === "member") { setErr("This account is a member account. Use the member portal."); return; }
      router.replace(next && next.startsWith("/admin") && next !== "/admin/login" ? next : landingFor(role, permissions));
    }
  }, [loading, user, role, permissions, next, router]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    try { await login(email.trim(), password); } catch (x) { setErr((x as Error).message); }
    setBusy(false);
  };
  return (
    <main className="flex min-h-dvh items-center justify-center p-4" style={{ background: "radial-gradient(ellipse at top, rgba(249,156,0,.15), transparent 60%), var(--bg)" }}>
      <form onSubmit={submit} className="a-card w-full max-w-sm space-y-4 p-5 sm:p-7" aria-label="Admin sign in">
        <div className="flex flex-col items-center gap-2 pb-1">
          <Image src={theme === "dark" ? "/images/FMFwhitelogo.svg" : "/images/FMFBlacklogo.svg"} alt="FitMindFlows" width={150} height={36} priority className="h-9 w-auto" />
          <h1 className="sr-only">Admin & staff sign in</h1>
          <p className="a-muted flex items-center gap-1.5 text-[12px]"><Lock size={12} />Staff & admin sign in</p>
        </div>
        {err && <div role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-[13px] text-red-500">{err}</div>}
        <Field label="Email"><Input type="email" required autoFocus autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Password"><div className="relative"><Input type={show ? "text" : "password"} required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="!pr-11" />
          <button type="button" aria-label={show ? "Hide password" : "Show password"} className="a-muted absolute right-0 top-0 flex h-full w-11 items-center justify-center" onClick={() => setShow(!show)}>{show ? <EyeOff size={15} /> : <Eye size={15} />}</button></div></Field>
        <Button type="submit" variant="primary" className="w-full !py-2.5" loading={busy}>Sign in</Button>
      </form>
    </main>
  );
}
export default function LoginPage() { return <Suspense><LoginForm /></Suspense>; }
