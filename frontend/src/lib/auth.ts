"use client";
import { PUBLIC_API_URL } from "./api";
import type { User } from "./types";

/**
 * Client auth helper. Access token lives in localStorage (short-lived, 30m); the rotating refresh token is
 * an httpOnly cookie set by the API (we also keep the body copy as a fallback for cross-site setups).
 */
const AT = "fmf_at";
const RT = "fmf_rt";
export class ApiError extends Error {
  constructor(public status: number, message: string, public data?: unknown) { super(message); }
}
const ls = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
  del: (k: string) => { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};
/**
 * `fmf_session=1` is a lightweight, non-httpOnly marker cookie so middleware can guard /account/* before render.
 * It is NOT a credential: the API still authorises every request; this only decides whether to bounce to /login.
 */
const SESSION_COOKIE = "fmf_session";
const setMarker = (on: boolean) => {
  try { document.cookie = on ? `${SESSION_COOKIE}=1; path=/; max-age=2592000; SameSite=Lax` : `${SESSION_COOKIE}=; path=/; max-age=0; SameSite=Lax`; } catch { /* ignore */ }
};
/** Re-create the marker for sessions that pre-date it (tokens in localStorage). Returns whether a session exists. */
export function syncSessionMarker(): boolean {
  const on = !!(ls.get(AT) || ls.get(RT));
  setMarker(on);
  return on;
}
export const getAccessToken = () => ls.get(AT);
export const hasSession = () => !!(ls.get(AT) || ls.get(RT));
export function setTokens(t: { access_token?: string; refresh_token?: string }) {
  if (t.access_token) ls.set(AT, t.access_token);
  if (t.refresh_token) ls.set(RT, t.refresh_token);
  if (t.access_token || t.refresh_token) setMarker(true);
  try { window.dispatchEvent(new Event("fmf-auth")); } catch { /* ignore */ }
}
export function clearTokens() {
  ls.del(AT); ls.del(RT); setMarker(false);
  try { window.dispatchEvent(new Event("fmf-auth")); } catch { /* ignore */ }
}

function detailOf(data: unknown, fallback: string): string {
  if (data && typeof data === "object") {
    const d = (data as { detail?: unknown; message?: unknown }).detail ?? (data as { message?: unknown }).message;
    if (typeof d === "string") return d;
    if (Array.isArray(d)) return d.map((e) => (typeof e === "object" && e && "msg" in e ? String((e as { msg: unknown }).msg) : String(e))).join(", ");
  }
  return fallback;
}

let refreshing: Promise<boolean> | null = null;
export function refreshSession(): Promise<boolean> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const rt = ls.get(RT);
      const res = await fetch(`${PUBLIC_API_URL}/auth/refresh`, {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(rt ? { refresh_token: rt } : {}),
      });
      if (!res.ok) return false;
      setTokens(await res.json());
      return true;
    } catch { return false; } finally { setTimeout(() => { refreshing = null; }, 0); }
  })();
  return refreshing;
}

export interface ReqOpts { method?: string; body?: unknown; auth?: boolean; signal?: AbortSignal; formData?: FormData }
/** Fetch from the browser with silent refresh on 401. */
export async function api<T = unknown>(path: string, o: ReqOpts = {}): Promise<T> {
  const { method = o.body || o.formData ? "POST" : "GET", body, auth = true, signal, formData } = o;
  const run = () => {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const t = getAccessToken();
    if (auth && t) headers.Authorization = `Bearer ${t}`;
    return fetch(`${PUBLIC_API_URL}${path}`, { method, headers, credentials: "include", signal, body: formData ?? (body !== undefined ? JSON.stringify(body) : undefined) });
  };
  let res = await run();
  if (res.status === 401 && auth) {
    if (await refreshSession()) res = await run();
    else clearTokens();
  }
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) throw new ApiError(res.status, detailOf(data, res.statusText || "Request failed"), data);
  return data as T;
}

/**
 * Referral attribution: a code arriving on `/signup?ref=CODE` must survive the visitor browsing elsewhere before
 * they actually sign up, so it is written to both localStorage (primary) and a plain cookie (fallback for
 * localStorage-blocked browsers) with a 30-day expiry, then read back by `SignupForm` and cleared after use.
 */
const REF_KEY = "fmf_ref";
export function saveReferralCode(code: string) {
  const c = code.trim().slice(0, 40);
  if (!c) return;
  ls.set(REF_KEY, c);
  try { document.cookie = `${REF_KEY}=${encodeURIComponent(c)}; path=/; max-age=${30 * 86400}; SameSite=Lax`; } catch { /* ignore */ }
}
export function getReferralCode(): string | null {
  const fromLs = ls.get(REF_KEY);
  if (fromLs) return fromLs;
  try {
    const m = document.cookie.match(/(?:^|; )fmf_ref=([^;]*)/);
    return m ? decodeURIComponent(m[1]) : null;
  } catch { return null; }
}
export function clearReferralCode() {
  ls.del(REF_KEY);
  try { document.cookie = `${REF_KEY}=; path=/; max-age=0; SameSite=Lax`; } catch { /* ignore */ }
}

export const isApiError = (e: unknown): e is ApiError => e instanceof ApiError;
export const errMsg = (e: unknown, fallback = "Something went wrong. Please try again.") => (e instanceof Error && e.message ? e.message : fallback);

export interface AuthResult { access_token?: string; refresh_token?: string; user?: User }
export async function loginWithPassword(email: string, password: string) {
  const r = await api<AuthResult>("/auth/login", { body: { email, password }, auth: false });
  setTokens(r); return r;
}
/** Google Identity Services: exchange the ID token (credential) for our own session. Body per POST /auth/google: {id_token}. */
export async function loginWithGoogle(idToken: string) {
  const r = await api<AuthResult>("/auth/google", { body: { id_token: idToken }, auth: false });
  setTokens(r); return r;
}
export async function logout() {
  try { await api("/auth/logout", { method: "POST", body: { refresh_token: ls.get(RT) } }); } catch { /* ignore */ }
  clearTokens();
}
export const fetchMe = () => api<User>("/auth/me");
/** Post-login destination: honour ?next= only for same-site paths; staff go to admin. */
export function landingFor(user: User | undefined, next?: string | null) {
  if (next && next.startsWith("/") && !next.startsWith("//")) return next;
  const role = typeof user?.role === "string" ? user.role : user?.role?.name;
  return role && role !== "member" ? "/admin" : "/account";
}
