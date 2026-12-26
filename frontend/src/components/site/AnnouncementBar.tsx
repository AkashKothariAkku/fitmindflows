"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { Offer } from "@/lib/types";

export function AnnouncementBar({ offer, text }: { offer?: Offer; text?: string }) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => { try { if (sessionStorage.getItem("fmf-topbar") === "1") setHidden(true); } catch { /* ignore */ } }, []);
  const msg = offer?.title || text;
  if (!msg || hidden) return null;
  return (
    <div className="relative bg-brand text-ink">
      <div className="container-site flex min-h-9 items-center justify-center gap-3 py-2 pr-8 text-center text-xs font-semibold sm:text-sm">
        <p>{msg}{offer?.subtitle ? <span className="hidden font-normal sm:inline"> — {offer.subtitle}</span> : null}</p>
        {offer?.cta_url && <Link href={offer.cta_url} className="shrink-0 px-1 py-1.5 underline underline-offset-2">{offer.cta_label || "Claim offer"}</Link>}
      </div>
      <button type="button" aria-label="Dismiss announcement" onClick={() => { setHidden(true); try { sessionStorage.setItem("fmf-topbar", "1"); } catch { /* ignore */ } }}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 hover:bg-black/10"><X className="h-4 w-4" /></button>
    </div>
  );
}
