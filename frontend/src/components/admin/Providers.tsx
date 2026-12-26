"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "@/lib/admin/auth";
import { ToastProvider } from "./ui";
import { useVisualViewportVars } from "@/lib/admin/hooks";

type Theme = "light" | "dark";
const ThemeCtx = createContext<{ theme: Theme; toggle: () => void }>({ theme: "light", toggle: () => {} });
export const useTheme = () => useContext(ThemeCtx);

export function AdminProviders({ children }: { children: React.ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: (n, e) => { const st = (e as unknown as { status?: number }).status; return n < 1 && !(st && st < 500); }, refetchOnWindowFocus: false } } }));
  const [theme, setTheme] = useState<Theme>("light");
  useVisualViewportVars();
  useEffect(() => {
    let t: string | null = null;
    try { t = localStorage.getItem("fmf_admin_theme"); } catch { /* ignore */ }
    setTheme(t === "dark" || (!t && window.matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light");
  }, []);
  const toggle = () => setTheme((p) => { const n = p === "dark" ? "light" : "dark"; try { localStorage.setItem("fmf_admin_theme", n); } catch { /* ignore */ } return n; });
  return (
    <ThemeCtx.Provider value={{ theme, toggle }}>
      <div className="adm" data-atheme={theme}>
        <QueryClientProvider client={qc}><AuthProvider><ToastProvider>{children}</ToastProvider></AuthProvider></QueryClientProvider>
      </div>
    </ThemeCtx.Provider>
  );
}
