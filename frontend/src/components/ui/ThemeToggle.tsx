"use client";
import { Moon, Sun } from "lucide-react";

const KEY = "fmf_theme";
/** Light/dark switch for the public site and member area. State lives on <html data-site-theme>; both icons are in the SSR HTML and CSS picks one, so there is no hydration mismatch or flash. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const toggle = () => {
    const el = document.documentElement;
    const next = el.getAttribute("data-site-theme") === "light" ? "dark" : "light";
    el.setAttribute("data-site-theme", next);
    try { localStorage.setItem(KEY, next); } catch { /* ignore */ }
    try { document.cookie = `${KEY}=${next}; path=/; max-age=31536000; SameSite=Lax`; } catch { /* ignore */ }
  };
  return (
    <button type="button" onClick={toggle} aria-label="Switch between light and dark theme" title="Switch theme"
      className={`inline-flex h-10 w-10 items-center justify-center rounded-full text-white/80 transition hover:bg-white/10 hover:text-white ${className}`}>
      <Sun className="theme-when-dark h-5 w-5" aria-hidden />
      <Moon className="theme-when-light h-5 w-5" aria-hidden />
    </button>
  );
}
