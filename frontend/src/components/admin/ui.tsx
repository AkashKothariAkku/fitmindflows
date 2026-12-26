"use client";
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Check, ChevronDown, Info, Loader2, X, Inbox } from "lucide-react";
import { cn, STATUS_TONE, humanize } from "@/lib/admin/util";

/* ---------- Toast ---------- */
type Toast = { id: number; kind: "ok" | "err" | "info"; text: string };
const ToastCtx = createContext<{ push: (kind: Toast["kind"], text: string) => void } | null>(null);
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const push = useCallback((kind: Toast["kind"], text: string) => {
    const id = Date.now() + Math.random();
    setList((l) => [...l, { id, kind, text }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), kind === "err" ? 6000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={{ push }}>
      {children}
      <div className="pointer-events-none fixed inset-x-3 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[100] flex flex-col items-end gap-2 sm:left-auto sm:right-4" role="status" aria-live="polite" aria-atomic="false">
        {list.map((t) => (
          <div key={t.id} className="a-card pointer-events-auto flex w-full max-w-sm items-start gap-2 px-3 py-2.5 text-[13px] sm:w-auto" style={{ animation: "atoast .2s" }}>
            {t.kind === "ok" ? <Check size={16} className="mt-0.5 text-green-500" /> : t.kind === "err" ? <AlertTriangle size={16} className="mt-0.5 text-red-500" /> : <Info size={16} className="mt-0.5 text-blue-500" />}
            <span className="min-w-0 break-words">{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export function useToast() {
  const c = useContext(ToastCtx);
  if (!c) throw new Error("ToastProvider missing");
  return { ok: (t: string) => c.push("ok", t), err: (t: string) => c.push("err", t), info: (t: string) => c.push("info", t) };
}

/* ---------- Buttons & inputs ---------- */
type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "default" | "primary" | "danger" | "ghost"; size?: "sm" | "md"; loading?: boolean };
export function Button({ variant = "default", size = "md", loading, className, children, disabled, type = "button", ...p }: BtnProps) {
  return (
    <button type={type} disabled={disabled || loading} {...p}
      className={cn("a-btn", variant === "primary" && "a-btn-primary", variant === "danger" && "a-btn-danger", variant === "ghost" && "a-btn-ghost", size === "sm" && "a-btn-sm", className)}>
      {loading && <Loader2 size={14} className="animate-spin" />}{children}
    </button>
  );
}
export const IconButton = ({ label, className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) => (
  <button type="button" aria-label={label} title={label} {...p} className={cn("a-btn a-btn-ghost a-btn-sm !px-1.5", className)} />
);

export function Field({ label, required, help, error, children, className }: { label?: string; required?: boolean; help?: string; error?: string; children: React.ReactNode; className?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const base = useId();
  // Associate the visible <label> with the first form control rendered inside (children are arbitrary components).
  useLayoutEffect(() => {
    const w = wrap.current; if (!w) return;
    const lab = w.querySelector<HTMLLabelElement>(":scope > label");
    const ctl = w.querySelector<HTMLElement>("input:not([type=hidden]):not([type=file]), select, textarea, [role=switch], .ProseMirror");
    if (!lab || !ctl) return;
    if (!ctl.id) ctl.id = `${base}-c`;
    if (ctl.classList.contains("ProseMirror")) { ctl.setAttribute("aria-labelledby", `${base}-l`); lab.id = `${base}-l`; lab.removeAttribute("for"); return; }
    lab.htmlFor = ctl.id;
    if (error) { ctl.setAttribute("aria-invalid", "true"); ctl.setAttribute("aria-describedby", `${base}-e`); } else { ctl.removeAttribute("aria-invalid"); ctl.removeAttribute("aria-describedby"); }
  });
  return (
    <div className={className} ref={wrap}>
      {label && <label className="a-label">{label}{required && <span className="text-red-500" aria-hidden="true"> *</span>}{required && <span className="sr-only"> (required)</span>}</label>}
      {children}
      {error ? <p id={`${base}-e`} role="alert" className="mt-1 text-[11.5px] text-red-500">{error}</p> : help ? <p className="a-help">{help}</p> : null}
    </div>
  );
}
export const Input = ({ className, ...p }: React.ComponentProps<"input">) => <input {...p} className={cn("a-input", className)} />;
export const Textarea = ({ className, ...p }: React.ComponentProps<"textarea">) => <textarea {...p} className={cn("a-input", className)} />;
export function Select({ className, options, placeholder, ...p }: React.SelectHTMLAttributes<HTMLSelectElement> & { options: (string | { value: string; label: string })[]; placeholder?: string }) {
  return (
    <select {...p} className={cn("a-input pr-7", className)}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => { const v = typeof o === "string" ? o : o.value; return <option key={v} value={v}>{typeof o === "string" ? humanize(o) : o.label}</option>; })}
    </select>
  );
}
export function Toggle({ checked, onChange, label, disabled, ariaLabel }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean; ariaLabel?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={ariaLabel || label} disabled={disabled} onClick={() => onChange(!checked)}
      className="inline-flex items-center gap-2 disabled:opacity-50">
      <span className="relative h-5 w-9 rounded-full transition-colors" style={{ background: checked ? "var(--accent)" : "var(--line)" }}>
        <span className="absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all" style={{ left: checked ? 18 : 2 }} />
      </span>
      {label && <span className="text-[13px]">{label}</span>}
    </button>
  );
}
export function Checkbox({ checked, onChange, label, indeterminate, hideLabel }: { checked: boolean; onChange: (v: boolean) => void; label?: string; indeterminate?: boolean; hideLabel?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = !!indeterminate; }, [indeterminate]);
  return (
    <label className="inline-flex cursor-pointer items-center gap-2">
      <input ref={ref} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label ?? "select"} className="h-4 w-4 cursor-pointer accent-[#f99c00]" />
      {label && !hideLabel && <span>{label}</span>}
    </label>
  );
}

export function Badge({ children, tone }: { children: React.ReactNode; tone?: string }) {
  const t = tone ?? (typeof children === "string" ? STATUS_TONE[children] ?? "" : "");
  return <span className={cn("a-badge", t)}>{typeof children === "string" ? humanize(children) : children}</span>;
}
export const Spinner = ({ size = 18 }: { size?: number }) => <Loader2 size={size} className="animate-spin a-muted" />;
export const Skeleton = ({ className }: { className?: string }) => <div className={cn("a-skel", className)} />;
export function EmptyState({ title = "Nothing here yet", hint, action, icon, titleAs: Title = "p" }: { title?: string; hint?: string; action?: React.ReactNode; icon?: React.ReactNode; titleAs?: "p" | "h1" }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <div className="a-muted">{icon ?? <Inbox size={32} />}</div>
      <Title className="font-semibold">{title}</Title>
      {hint && <p className="a-muted max-w-sm text-[13px]">{hint}</p>}
      {action}
    </div>
  );
}
export const Card = ({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) => <div {...p} className={cn("a-card", className)} />;
export function CardHeader({ title, actions, sub }: { title: React.ReactNode; actions?: React.ReactNode; sub?: string }) {
  return (
    <div className="a-bb flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3">
      <div className="min-w-0"><h2 className="text-[14.5px] font-semibold">{title}</h2>{sub && <p className="a-muted text-[12px]">{sub}</p>}</div>{actions}
    </div>
  );
}
export function PageHeader({ title, sub, actions }: { title: React.ReactNode; sub?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0"><h1 className="font-display text-xl font-bold tracking-tight sm:text-2xl">{title}</h1>{sub && <p className="a-muted mt-0.5">{sub}</p>}</div>
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    </div>
  );
}
export function Tabs({ tabs, value, onChange }: { tabs: { id: string; label: React.ReactNode }[]; value: string; onChange: (v: string) => void }) {
  const onKey = (e: React.KeyboardEvent) => {
    const i = tabs.findIndex((t) => t.id === value);
    const n = e.key === "ArrowRight" ? (i + 1) % tabs.length : e.key === "ArrowLeft" ? (i - 1 + tabs.length) % tabs.length : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : -1;
    if (n < 0) return;
    e.preventDefault(); onChange(tabs[n].id);
    requestAnimationFrame(() => (e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role=tab]')[n]?.focus());
  };
  return (
    <div className="a-hscroll a-bb flex gap-1 on-bg" role="tablist" onKeyDown={onKey}>
      {tabs.map((t) => <button key={t.id} type="button" role="tab" aria-selected={value === t.id} tabIndex={value === t.id ? 0 : -1} className={cn("a-tab", value === t.id && "active")} onClick={() => onChange(t.id)}>{t.label}</button>)}
    </div>
  );
}

/* ---------- Overlays ---------- */
/** Sheets render inside .adm (for theme variables) but outside their trigger so nested dialogs are never clipped/transformed by a parent dialog. */
const inAdm = (n: React.ReactNode) => (typeof document === "undefined" ? n : createPortal(n, document.querySelector<HTMLElement>(".adm") ?? document.body));
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"]),[contenteditable="true"]';
const overlayStack: symbol[] = [];
/** Escape-to-close (topmost overlay only), Tab focus trap, initial focus, focus restore and background scroll lock. */
export function useOverlay(open: boolean, onClose: () => void, ref: React.RefObject<HTMLElement | null>) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const me = Symbol("overlay");
    overlayStack.push(me);
    const prev = document.activeElement as HTMLElement | null;
    const node = ref.current;
    const items = () => (node ? Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement) : []);
    const t = setTimeout(() => {
      if (!node || node.contains(document.activeElement)) return;
      const body = node.querySelector<HTMLElement>("[data-autofocus]") ?? items().find((el) => !el.hasAttribute("data-close")) ?? node;
      body.focus();
    }, 0);
    const onKey = (e: KeyboardEvent) => {
      if (overlayStack[overlayStack.length - 1] !== me) return;
      if (e.key === "Escape") { if ((e.target as HTMLElement | null)?.closest?.("[data-esc-scope]")) return; e.stopPropagation(); closeRef.current(); return; }
      if (e.key !== "Tab" || !node) return;
      const list = items();
      if (!list.length) { e.preventDefault(); node.focus(); return; }
      const first = list[0], last = list[list.length - 1], cur = document.activeElement;
      if (!node.contains(cur)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && (cur === first || cur === node)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey, true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      clearTimeout(t);
      document.removeEventListener("keydown", onKey, true);
      const i = overlayStack.indexOf(me); if (i >= 0) overlayStack.splice(i, 1);
      if (!overlayStack.length) document.body.style.overflow = prevOverflow;
      if (prev && document.contains(prev)) prev.focus();
    };
  }, [open, ref]);
}
export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean }) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  useOverlay(open, onClose, ref);
  if (!open) return null;
  return inAdm(
    <>
      <div className="a-overlay" onClick={onClose} aria-hidden="true" />
      <div ref={ref} tabIndex={-1} className={cn("a-modal", wide && "wide")} role="dialog" aria-modal="true" aria-labelledby={id}>
        <div className="a-bb a-sheet-head flex items-center justify-between gap-2 px-4 py-3"><h2 id={id} className="min-w-0 break-words font-semibold">{title}</h2><IconButton label="Close dialog" data-close onClick={onClose}><X size={16} /></IconButton></div>
        <div className="a-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">{children}</div>
        {footer && <div className="a-bt a-sheet-foot flex justify-end gap-2 px-4 py-3">{footer}</div>}
      </div>
    </>,
  );
}
export function Drawer({ open, onClose, title, children, footer, sub }: { open: boolean; onClose: () => void; title: React.ReactNode; sub?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  useOverlay(open, onClose, ref);
  if (!open) return null;
  return inAdm(
    <>
      <div className="a-overlay" onClick={onClose} aria-hidden="true" />
      <div ref={ref} tabIndex={-1} className="a-drawer" role="dialog" aria-modal="true" aria-labelledby={id}>
        <div className="a-bb a-sheet-head flex items-center justify-between gap-2 px-4 py-3 sm:px-5 sm:py-3.5"><div className="min-w-0"><h2 id={id} className="break-words font-display text-lg font-bold">{title}</h2>{sub && <p className="a-muted break-words text-[12px]">{sub}</p>}</div><IconButton label="Close panel" data-close onClick={onClose}><X size={18} /></IconButton></div>
        <div className="a-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">{children}</div>
        {footer && <div className="a-bt a-panel a-sheet-foot flex justify-end gap-2 px-4 py-3 sm:px-5">{footer}</div>}
      </div>
    </>,
  );
}
export function ConfirmDialog({ open, onClose, onConfirm, title = "Are you sure?", message, confirmLabel = "Confirm", danger, loading }: { open: boolean; onClose: () => void; onConfirm: () => void; title?: string; message?: React.ReactNode; confirmLabel?: string; danger?: boolean; loading?: boolean }) {
  return (
    <Modal open={open} onClose={onClose} title={title} footer={<><Button onClick={onClose}>Cancel</Button><Button variant={danger ? "danger" : "primary"} loading={loading} onClick={onConfirm}>{confirmLabel}</Button></>}>
      <p className="a-muted">{message}</p>
    </Modal>
  );
}
export function Dropdown({ label, children, align = "right", ariaLabel }: { label: React.ReactNode; children: React.ReactNode; align?: "left" | "right"; ariaLabel?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); ref.current?.querySelector("button")?.focus(); } };
    document.addEventListener("mousedown", h);
    document.addEventListener("keydown", k);
    return () => { document.removeEventListener("mousedown", h); document.removeEventListener("keydown", k); };
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <Button size="sm" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="true" aria-label={ariaLabel}>{label}<ChevronDown size={13} aria-hidden="true" /></Button>
      {open && <div className={cn("a-card absolute z-30 mt-1 max-h-72 min-w-[180px] max-w-[calc(100vw-2rem)] overflow-auto p-1.5", align === "right" ? "right-0" : "left-0")}>{children}</div>}
    </div>
  );
}
