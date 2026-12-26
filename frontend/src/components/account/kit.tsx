"use client";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { toList } from "@/lib/api";
import { api } from "@/lib/auth";
import { Skeleton } from "@/components/ui/Card";
import { cn } from "@/components/ui/cn";

/** GET a member endpoint and normalise to an array. */
export function useList<T>(path: string, enabled = true) {
  return useQuery<T[]>({ queryKey: ["list", path], queryFn: async () => toList<T>(await api(path)), enabled });
}
export function useGet<T>(path: string, enabled = true) {
  return useQuery<T>({ queryKey: ["get", path], queryFn: () => api<T>(path), enabled });
}
export function PageTitle({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="font-display text-3xl font-bold uppercase text-white">{title}</h1>{sub && <p className="mt-1 text-sm text-white/60">{sub}</p>}</div>{action}
    </div>
  );
}
export function Panel({ title, children, className, action }: { title?: string; children: ReactNode; className?: string; action?: ReactNode }) {
  return (
    // min-w-0: as a CSS grid/flex item this must be allowed to shrink below its content's intrinsic width (e.g. a long
    // unbroken URL in a child) — grid/flex items default to `min-width: auto`, which otherwise overflows the track.
    <section className={cn("min-w-0 rounded-2xl border border-white/10 bg-white/[0.04] p-5 sm:p-6", className)}>
      {(title || action) && <div className="mb-4 flex items-center justify-between gap-3"><h2 className="font-display text-lg font-bold uppercase text-white">{title}</h2>{action}</div>}
      {children}
    </section>
  );
}
export const Loading = ({ rows = 3 }: { rows?: number }) => <div className="space-y-3" aria-busy="true">{Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-16" />)}</div>;
export const Muted = ({ children }: { children: ReactNode }) => <p className="text-sm text-white/60">{children}</p>;
export const statusTone = (s: string) => ({ active: "success", paid: "success", booked: "success", attended: "success", pending: "brand", created: "brand", waitlist: "brand", frozen: "brand", expired: "danger", failed: "danger", cancelled: "danger", refunded: "neutral", no_show: "danger" } as const)[s as "active"] ?? "neutral";
