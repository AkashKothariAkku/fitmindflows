"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "./cn";

/** Accessible modal built on the native <dialog> element (focus trap + Esc handled by the browser). */
export function Modal({ open, onClose, title, children, className, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; className?: string; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current; if (!d) return;
    if (open && !d.open) { d.showModal(); document.body.style.overflow = "hidden"; }
    if (!open && d.open) d.close();
    return () => { document.body.style.overflow = ""; };
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }} aria-label={title}
      className={cn("m-auto w-[calc(100%-2rem)] rounded-2xl border border-white/10 bg-ink-800 p-0 text-white backdrop:bg-black/70 backdrop:backdrop-blur-sm", wide ? "max-w-3xl" : "max-w-lg", className)}>
      <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
        <h2 className="font-display text-lg font-bold">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close dialog" className="rounded-full p-1.5 text-white/70 hover:bg-white/10 hover:text-white"><X className="h-5 w-5" /></button>
      </div>
      <div className="max-h-[75vh] overflow-y-auto p-6">{open ? children : null}</div>
    </dialog>
  );
}
