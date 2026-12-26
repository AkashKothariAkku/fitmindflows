"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { api, errMsg } from "@/lib/auth";

export function NewsletterForm() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "ok">("idle");
  const [err, setErr] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(""); setState("busy");
    try { await api("/public/newsletter", { auth: false, body: { email } }); setState("ok"); } catch (x) { setErr(errMsg(x)); setState("idle"); }
  }
  if (state === "ok") return <p role="status" className="text-sm text-emerald-400">You are in. Watch your inbox for fitness tips and offers.</p>;
  return (
    <form onSubmit={submit} className="flex w-full max-w-md gap-2">
      <label htmlFor="nl-email" className="sr-only">Email address</label>
      <input id="nl-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your email" autoComplete="email" className="field h-11 flex-1 rounded-full" />
      <Button type="submit" size="md" loading={state === "busy"}>Subscribe</Button>
      {err && <span role="alert" className="sr-only">{err}</span>}
    </form>
  );
}
