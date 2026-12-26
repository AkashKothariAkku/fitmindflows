"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { errMsg, fetchMe, landingFor, loginWithGoogle } from "@/lib/auth";

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
const SRC = "https://accounts.google.com/gsi/client";

interface Gis { accounts: { id: { initialize: (c: unknown) => void; renderButton: (el: HTMLElement, o: unknown) => void } } }
declare global { interface Window { google?: Gis } }

let loader: Promise<void> | null = null;
/** Google Identity Services is loaded only when this component mounts (i.e. /login and /signup), never site-wide. */
const loadGis = () => (loader ??= new Promise<void>((res, rej) => {
  if (window.google?.accounts) return res();
  const s = document.createElement("script");
  s.src = SRC; s.async = true; s.defer = true;
  s.onload = () => res(); s.onerror = () => { loader = null; rej(new Error("Google sign-in could not be loaded")); };
  document.head.appendChild(s);
}));

/** Renders nothing unless NEXT_PUBLIC_GOOGLE_CLIENT_ID is configured. */
export function GoogleButton({ label = "signin_with" }: { label?: "signin_with" | "signup_with" }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!CLIENT_ID || !box.current) return;
    let dead = false;
    const el = box.current;
    loadGis().then(() => {
      if (dead || !window.google) return;
      window.google.accounts.id.initialize({
        client_id: CLIENT_ID,
        callback: async (resp: { credential?: string }) => {
          if (!resp.credential) return;
          try {
            const r = await loginWithGoogle(resp.credential);
            let user = r.user;
            if (!user) { try { user = await fetchMe(); } catch { /* ignore */ } }
            const next = new URLSearchParams(window.location.search).get("next");
            router.replace(landingFor(user, next));
          } catch (e) { setErr(errMsg(e, "Google sign-in failed.")); }
        },
      });
      window.google.accounts.id.renderButton(el, { theme: document.documentElement.getAttribute("data-site-theme") === "light" ? "outline" : "filled_black", size: "large", shape: "pill", text: label, width: Math.min(340, el.clientWidth || 320) });
    }).catch((e) => !dead && setErr(errMsg(e)));
    return () => { dead = true; };
  }, [label, router]);
  if (!CLIENT_ID) return null;
  return (
    <div className="mt-2">
      <div className="mb-4 flex items-center gap-3 text-xs uppercase tracking-widest text-white/60" aria-hidden><span className="h-px flex-1 bg-white/15" />or<span className="h-px flex-1 bg-white/15" /></div>
      <div ref={box} className="flex min-h-11 justify-center" />
      {err && <p role="alert" className="mt-2 text-center text-sm text-red-400">{err}</p>}
    </div>
  );
}
