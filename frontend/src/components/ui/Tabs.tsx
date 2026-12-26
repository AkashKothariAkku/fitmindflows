"use client";
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "./cn";

export interface TabItem { id: string; label: ReactNode; content?: ReactNode }
/** Roving-tabindex tabs. Pass `content` for self-contained panels or use `value`/`onChange` for controlled pills. */
export function Tabs({ tabs, value, onChange, className, ariaLabel = "Tabs", pills }: { tabs: TabItem[]; value?: string; onChange?: (id: string) => void; className?: string; ariaLabel?: string; pills?: boolean }) {
  const [inner, setInner] = useState(tabs[0]?.id);
  const active = value ?? inner;
  const base = useId();
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const set = (id: string) => { setInner(id); onChange?.(id); refs.current[id]?.focus(); };
  const onKey = (e: KeyboardEvent) => {
    const i = tabs.findIndex((t) => t.id === active);
    if (e.key === "ArrowRight") set(tabs[(i + 1) % tabs.length].id);
    else if (e.key === "ArrowLeft") set(tabs[(i - 1 + tabs.length) % tabs.length].id);
  };
  return (
    <div className={className}>
      <div role="tablist" aria-label={ariaLabel} onKeyDown={onKey} className={cn("no-scrollbar flex gap-2 overflow-x-auto", !pills && "border-b border-white/10")}>
        {tabs.map((t) => (
          <button key={t.id} ref={(el) => { refs.current[t.id] = el; }} role="tab" id={`${base}-t-${t.id}`} aria-selected={active === t.id} aria-controls={t.content !== undefined ? `${base}-p-${t.id}` : undefined} tabIndex={active === t.id ? 0 : -1}
            onClick={() => set(t.id)}
            className={cn("shrink-0 whitespace-nowrap px-4 py-2 text-sm font-semibold transition", pills ? "rounded-full border" : "border-b-2 -mb-px",
              active === t.id ? (pills ? "border-brand bg-brand text-ink" : "border-brand text-brand") : (pills ? "border-white/15 text-white/70 hover:border-white/40" : "border-transparent text-white/60 hover:text-white"))}>
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t) => t.content !== undefined && (
        <div key={t.id} role="tabpanel" id={`${base}-p-${t.id}`} aria-labelledby={`${base}-t-${t.id}`} hidden={active !== t.id} className="pt-6">{active === t.id && t.content}</div>
      ))}
    </div>
  );
}
