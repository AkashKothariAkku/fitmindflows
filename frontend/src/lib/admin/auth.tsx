"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, tokens, Row } from "./api";

export function hasPerm(perms: string[] | undefined, need?: string | string[]): boolean {
  if (!need) return true;
  if (Array.isArray(need)) return need.some((n) => hasPerm(perms, n));
  if (!perms) return false;
  if (perms.includes("*") || perms.includes(need)) return true;
  const [res, act] = need.split(":");
  if (perms.includes(`${res}:manage`)) return true;
  if (!act) return perms.some((p) => p.startsWith(`${res}:`));
  return false;
}

type AuthState = {
  user: Row | null; permissions: string[]; role: string; loading: boolean;
  can: (p?: string | string[]) => boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  reload: () => Promise<void>;
};
const Ctx = createContext<AuthState | null>(null);
export const useAuth = () => { const c = useContext(Ctx); if (!c) throw new Error("AuthProvider missing"); return c; };

function roleName(u: Row | null): string {
  const r = u?.role;
  return typeof r === "string" ? r : r?.name ?? u?.role_name ?? "";
}

const STAFF_LANDING: Record<string, string> = {
  front_desk: "/admin/checkin", trainer: "/admin/my-classes", sales: "/admin/leads",
  content_editor: "/admin/blog-posts", accountant: "/admin/payments",
};
export function landingFor(role: string, perms: string[]): string {
  if (STAFF_LANDING[role]) return STAFF_LANDING[role];
  if (hasPerm(perms, "dashboard:read")) return "/admin";
  return "/admin/forbidden";
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Row | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    if (!tokens.access() && !tokens.refresh()) { setMe(null); setLoading(false); return; }
    try { setMe(await api.get("/auth/me")); } catch { setMe(null); tokens.clear(); }
    setLoading(false);
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => {
    const h = () => { tokens.clear(); setMe(null); };
    window.addEventListener("admin:logout", h);
    return () => window.removeEventListener("admin:logout", h);
  }, []);

  const value = useMemo<AuthState>(() => {
    const u = (me?.user as Row | undefined) ?? me;
    const permissions: string[] = (me?.permissions as string[]) ?? (u?.permissions as string[]) ?? [];
    return {
      user: u ?? null, permissions, role: roleName(me?.role ? { role: me.role } : u ?? null) || roleName(u ?? null), loading,
      can: (p) => hasPerm(permissions, p),
      login: async (email, password) => {
        const r = await api.post("/auth/login", { email, password });
        tokens.set(r.access_token ?? r.access, r.refresh_token ?? r.refresh);
        await reload();
      },
      logout: async () => {
        try { await api.post("/auth/logout", { refresh_token: tokens.refresh() }); } catch { /* ignore */ }
        tokens.clear(); setMe(null);
      },
      reload,
    };
  }, [me, loading, reload]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
