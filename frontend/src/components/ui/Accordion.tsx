import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./cn";

/** Server-rendered accordion on native <details>: content is in the HTML (SEO) and needs no client JS. */
export function Accordion({ items, className, light }: { items: { id: string; title: ReactNode; body?: ReactNode; html?: string }[]; className?: string; light?: boolean }) {
  return (
    <div className={cn("divide-y", light ? "divide-ink-200 rounded-2xl border border-ink-200" : "divide-white/10 rounded-2xl border border-white/10 bg-white/[0.03]", className)}>
      {items.map((it) => (
        <details key={it.id} className="group">
          <summary className={cn("flex cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left font-semibold sm:px-6 sm:py-5", light ? "text-ink" : "text-white")}>
            <h3 className="text-base font-semibold sm:text-lg">{it.title}</h3>
            <ChevronDown className="h-5 w-5 shrink-0 text-brand transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          {it.html !== undefined
            ? <div className={cn("prose max-w-none px-5 pb-5 sm:px-6", light ? "" : "prose-invert prose-a:text-brand")} dangerouslySetInnerHTML={{ __html: it.html }} />
            : <div className={cn("px-5 pb-5 text-sm sm:px-6", light ? "text-ink-500" : "text-white/70")}>{it.body}</div>}
        </details>
      ))}
    </div>
  );
}
