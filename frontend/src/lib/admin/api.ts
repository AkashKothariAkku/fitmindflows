"use client";
/* Admin API client: bearer auth, silent refresh (single-flight), typed errors, uploads, CSV download. */

const DEFAULT_BASE = process.env.NODE_ENV === "production" ? "/api/v1" : "http://localhost:8000/api/v1";
export const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? DEFAULT_BASE).replace(/\/$/, "");
export const API_ORIGIN = API_BASE.replace(/\/api\/v1$/, "");
const AK = "fmf_admin_access";
const RK = "fmf_admin_refresh";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;
export type Paged<T = Row> = { items: T[]; total: number; page: number; page_size: number };

export class ApiError extends Error {
  constructor(public status: number, message: string, public required?: string | string[], public body?: unknown) {
    super(message);
  }
}

const ls = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
  del: (k: string) => { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};

export const tokens = {
  access: () => ls.get(AK),
  refresh: () => ls.get(RK),
  set(access?: string | null, refresh?: string | null) {
    if (access) ls.set(AK, access);
    if (refresh) ls.set(RK, refresh);
  },
  clear() { ls.del(AK); ls.del(RK); },
};

/** Turn a stored media url (maybe relative like /uploads/x.jpg) into an absolute one. */
export function mediaUrl(u?: string | null): string {
  if (!u) return "";
  if (/^(https?:|data:|blob:)/.test(u)) return u;
  if (/^\/(images|_next|icons?)\//.test(u)) return u; // frontend public assets (e.g. seeded logos), not API uploads
  return API_ORIGIN + (u.startsWith("/") ? u : "/" + u);
}

function detailOf(body: unknown, fallback: string): string {
  const b = body as Row | null;
  if (!b) return fallback;
  if (typeof b.detail === "string") return b.detail;
  if (Array.isArray(b.detail)) return b.detail.map((d: Row) => `${(d.loc ?? []).slice(1).join(".")}: ${d.msg}`).join("; ");
  if (typeof b.message === "string") return b.message;
  return fallback;
}

let refreshing: Promise<boolean> | null = null;
export function refreshTokens(): Promise<boolean> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const rt = tokens.refresh();
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(rt ? { refresh_token: rt } : {}),
      });
      if (!res.ok) return false;
      const j = await res.json();
      tokens.set(j.access_token ?? j.access, j.refresh_token ?? j.refresh);
      return !!(j.access_token ?? j.access);
    } catch { return false; } finally { setTimeout(() => { refreshing = null; }, 0); }
  })();
  return refreshing;
}

type Opts = { method?: string; body?: unknown; params?: Row; form?: FormData; raw?: boolean; noAuth?: boolean };

export function qs(params?: Row): string {
  if (!params) return "";
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    u.set(k, String(v));
  }
  const s = u.toString();
  return s ? `?${s}` : "";
}

async function doFetch(path: string, o: Opts): Promise<Response> {
  const headers: Record<string, string> = {};
  const t = tokens.access();
  if (t && !o.noAuth) headers.Authorization = `Bearer ${t}`;
  let body: BodyInit | undefined;
  if (o.form) body = o.form;
  else if (o.body !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(o.body); }
  return fetch(`${API_BASE}${path}${qs(o.params)}`, { method: o.method ?? "GET", headers, body, credentials: "include" });
}

export async function request<T = Row>(path: string, o: Opts = {}): Promise<T> {
  let res: Response;
  try { res = await doFetch(path, o); } catch { throw new ApiError(0, "Cannot reach the server. Is the API running?"); }
  if (res.status === 401 && !o.noAuth && !path.startsWith("/auth/login")) {
    if (await refreshTokens()) res = await doFetch(path, o);
    else if (typeof window !== "undefined") window.dispatchEvent(new Event("admin:logout"));
  }
  if (o.raw) return res as unknown as T;
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const b = data as Row | null;
    throw new ApiError(res.status, detailOf(data, res.statusText || "Request failed"), b?.required, data);
  }
  return data as T;
}

export const api = {
  get: <T = Row>(p: string, params?: Row) => request<T>(p, { params }),
  post: <T = Row>(p: string, body?: unknown) => request<T>(p, { method: "POST", body: body ?? {} }),
  patch: <T = Row>(p: string, body?: unknown) => request<T>(p, { method: "PATCH", body }),
  put: <T = Row>(p: string, body?: unknown) => request<T>(p, { method: "PUT", body }),
  del: <T = Row>(p: string) => request<T>(p, { method: "DELETE" }),
  upload: <T = Row>(p: string, file: File, extra?: Record<string, string>) => {
    const f = new FormData();
    f.append("file", file);
    Object.entries(extra ?? {}).forEach(([k, v]) => f.append(k, v));
    return request<T>(p, { method: "POST", form: f });
  },
};

/** Normalise list responses ({items,total} or bare array). */
export function asPaged(x: unknown): Paged {
  if (Array.isArray(x)) return { items: x, total: x.length, page: 1, page_size: x.length };
  const o = (x ?? {}) as Row;
  const items = o.items ?? o.results ?? o.data ?? [];
  return { items, total: o.total ?? items.length, page: o.page ?? 1, page_size: o.page_size ?? items.length };
}

export async function downloadCsv(path: string, params: Row | undefined, filename: string) {
  const res = await request<Response>(path, { params, raw: true });
  if (!res.ok) throw new ApiError(res.status, "Export failed");
  const blob = await res.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function clientCsv(rows: Row[], filename: string) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => esc(typeof r[c] === "object" ? JSON.stringify(r[c]) : r[c])).join(","))].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
