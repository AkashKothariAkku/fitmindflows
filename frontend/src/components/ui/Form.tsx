"use client";
import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "./cn";

interface FieldProps { label: string; error?: string; hint?: string; light?: boolean; className?: string; children: (id: string, describedBy?: string) => ReactNode }
export function Field({ label, error, hint, light, className, children }: FieldProps) {
  const id = useId();
  const dby = error ? `${id}-e` : hint ? `${id}-h` : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className={cn("mb-1.5 block text-xs font-semibold uppercase tracking-wider", light ? "text-ink-500" : "text-white/70")}>{label}</label>
      {children(id, dby)}
      {error ? <p id={`${id}-e`} role="alert" className="mt-1 text-xs text-red-400">{error}</p> : hint ? <p id={`${id}-h`} className="mt-1 text-xs text-white/60">{hint}</p> : null}
    </div>
  );
}

type Common = { label: string; error?: string; hint?: string; light?: boolean; wrapperClassName?: string };
export const Input = forwardRef<HTMLInputElement, Common & InputHTMLAttributes<HTMLInputElement>>(function Input({ label, error, hint, light, wrapperClassName, className, ...p }, ref) {
  return <Field label={label} error={error} hint={hint} light={light} className={wrapperClassName}>{(id, d) => <input ref={ref} id={id} aria-invalid={!!error} aria-describedby={d} className={cn(light ? "field-light" : "field", error && "border-red-500", className)} {...p} />}</Field>;
});
export const Textarea = forwardRef<HTMLTextAreaElement, Common & TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ label, error, hint, light, wrapperClassName, className, ...p }, ref) {
  return <Field label={label} error={error} hint={hint} light={light} className={wrapperClassName}>{(id, d) => <textarea ref={ref} id={id} rows={4} aria-invalid={!!error} aria-describedby={d} className={cn(light ? "field-light" : "field", error && "border-red-500", className)} {...p} />}</Field>;
});
export const Select = forwardRef<HTMLSelectElement, Common & SelectHTMLAttributes<HTMLSelectElement>>(function Select({ label, error, hint, light, wrapperClassName, className, children, ...p }, ref) {
  return <Field label={label} error={error} hint={hint} light={light} className={wrapperClassName}>{(id, d) => <select ref={ref} id={id} aria-invalid={!!error} aria-describedby={d} className={cn(light ? "field-light" : "field", "[&>option]:text-ink", error && "border-red-500", className)} {...p}>{children}</select>}</Field>;
});
