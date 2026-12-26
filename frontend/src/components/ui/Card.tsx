import type { HTMLAttributes } from "react";
import { Star } from "lucide-react";
import { cn } from "./cn";

export function Card({ className, light, ...p }: HTMLAttributes<HTMLDivElement> & { light?: boolean }) {
  return <div className={cn(light ? "rounded-2xl border border-ink-200 bg-paper shadow-sm" : "card-dark", className)} {...p} />;
}
const tones = { brand: "bg-brand/15 text-brand", neutral: "bg-white/10 text-white/80", success: "bg-emerald-500/15 text-emerald-400", danger: "bg-red-500/15 text-red-400", solid: "bg-brand text-ink" } as const;
export function Badge({ tone = "neutral", className, ...p }: HTMLAttributes<HTMLSpanElement> & { tone?: keyof typeof tones }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", tones[tone], className)} {...p} />;
}
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-xl bg-white/10", className)} />;
}
export function Stars({ value = 5, className }: { value?: number; className?: string }) {
  return (
    <span className={cn("inline-flex gap-0.5 text-brand", className)} role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} className={cn("h-4 w-4", i <= Math.round(value) ? "fill-current" : "opacity-30")} aria-hidden />)}
    </span>
  );
}
export function Spinner({ className }: { className?: string }) {
  return <span role="status" aria-label="Loading" className={cn("inline-block h-5 w-5 animate-spin rounded-full border-2 border-white/20 border-t-brand", className)} />;
}
export function EmptyState({ title, body, children }: { title: string; body?: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-white/15 p-10 text-center">
      <p className="font-display text-lg font-semibold text-white">{title}</p>
      {body && <p className="mx-auto mt-2 max-w-md text-sm text-white/60">{body}</p>}
      {children && <div className="mt-5 flex justify-center">{children}</div>}
    </div>
  );
}
