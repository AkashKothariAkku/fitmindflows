"use client";
import { useEffect, useState } from "react";
import { openStatus } from "@/lib/site";
import type { Branch } from "@/lib/types";

/** Open/closed badge computed in the browser (IST) so cached HTML never shows a stale state. */
export function OpenNow({ timings, className = "" }: { timings: Branch["timings"]; className?: string }) {
  const [s, setS] = useState<ReturnType<typeof openStatus> | null>(null);
  useEffect(() => { setS(openStatus(timings)); const i = setInterval(() => setS(openStatus(timings)), 60000); return () => clearInterval(i); }, [timings]);
  return (
    <span className={`inline-flex min-h-6 items-center gap-1.5 text-xs font-semibold ${className}`} aria-live="polite">
      {s && s.known && (<><span className={`h-2 w-2 rounded-full ${s.open ? "bg-emerald-400" : "bg-red-400"}`} aria-hidden /><span className={s.open ? "text-emerald-400" : "text-red-400"}>{s.label}</span></>)}
    </span>
  );
}
