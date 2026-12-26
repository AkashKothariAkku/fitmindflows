import Link from "next/link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "./cn";

const variants = {
  primary: "bg-brand text-ink hover:bg-brand-400 shadow-[0_8px_30px_-8px_rgba(249,156,0,.6)]",
  dark: "bg-ink-800 text-white hover:bg-ink-700 border border-white/10",
  light: "bg-paper text-ink hover:bg-ink-100",
  outline: "border border-white/25 text-white hover:border-brand hover:text-brand",
  "outline-light": "border border-ink-300 text-ink hover:border-brand hover:text-brand-700",
  ghost: "text-white/80 hover:bg-white/10 hover:text-white",
  danger: "bg-red-600 text-paper hover:bg-red-500",
} as const;
const sizes = { sm: "h-9 px-4 text-sm", md: "h-11 px-6 text-sm", lg: "h-14 px-8 text-base" } as const;

export interface ButtonStyleProps { variant?: keyof typeof variants; size?: keyof typeof sizes; className?: string; loading?: boolean; full?: boolean }
export const buttonClass = ({ variant = "primary", size = "md", className, full }: ButtonStyleProps) =>
  cn("inline-flex select-none items-center justify-center gap-2 rounded-full font-semibold tracking-wide transition duration-200 active:scale-[.98] disabled:pointer-events-none disabled:opacity-50", variants[variant], sizes[size], full && "w-full", className);

type BtnProps = ButtonStyleProps & { children: ReactNode } & (
  | ({ href: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "className" | "href">)
  | ({ href?: undefined } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className">)
);

export function Button(props: BtnProps) {
  const { variant, size, className, loading, full, children, ...rest } = props;
  const cls = buttonClass({ variant, size, className, full });
  if ("href" in rest && rest.href !== undefined) {
    const { href, ...a } = rest as { href: string } & AnchorHTMLAttributes<HTMLAnchorElement>;
    const external = /^(https?:|mailto:|tel:)/.test(href);
    return external ? <a href={href} className={cls} {...(/^https?:/.test(href) ? { target: "_blank", rel: "noopener noreferrer" } : {})} {...a}>{children}</a>
      : <Link href={href} className={cls} {...a}>{children}</Link>;
  }
  const b = rest as ButtonHTMLAttributes<HTMLButtonElement>;
  return (
    <button type="button" className={cls} disabled={loading || b.disabled} {...b}>
      {loading && <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M21 12a9 9 0 1 1-6.219-8.56" /></svg>}{children}
    </button>
  );
}
