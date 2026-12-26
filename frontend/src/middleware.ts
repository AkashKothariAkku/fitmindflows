import { NextResponse, type NextRequest } from "next/server";

/**
 * 1. Server-side guard for the member area: /account/* needs the `fmf_session` marker cookie (set by lib/auth on login), otherwise redirect to
 *    /login?next=... before anything renders. The client guard in components/account/Shell stays as a second layer, and the API still authorises every call.
 * 2. Fallback for admin-managed redirects: next.config `redirects()` is read at build/boot, so redirects created later in the admin panel are looked up here
 *    from GET /public/redirects, cached in memory for ~60s (stale-while-revalidate, fail-open).
 * 3. Dynamic-slug 404s: calling `notFound()` from inside a page (as the CMS/branch/program/trainer/job/blog detail routes do) is a known Next.js 15
 *    limitation — the initial HTML response is the bare `<html id="__next_error__">` shell (no lang, no header/footer/noindex) and the real not-found
 *    UI only appears after client hydration reads the RSC payload (github.com/vercel/next.js/issues/98295, unresolved upstream as of Next 15.5/16).
 *    `experimental.globalNotFound` (see next.config.mjs + app/global-not-found.tsx) only fixes URLs that match no route at all. So for slugs that belong
 *    to a tracked dynamic-content family we check existence here, before Next's router picks a page, and rewrite genuine misses to an unmatchable path
 *    (`/__nf/...`) so the request becomes a true "no route matched" 404 and gets the correctly-shelled global-not-found response instead.
 * 4. Area tagging for global-not-found: `experimental.globalNotFound` applies app-wide (there is no per-route-group opt-out in Next 15.5), so an
 *    unmatched `/admin/*` URL would otherwise render with the public site's chrome too. `/admin/*` requests get a `x-fmf-area: admin` request header
 *    stamped on here (nothing else — no redirect/content-exists logic, which only makes sense for the public site) so `global-not-found.tsx` can read
 *    it via `headers()` and branch to a minimal admin-styled 404 instead. This file never imports from `src/app/admin` or `src/components/admin`.
 */
const API = (process.env.INTERNAL_API_URL || process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");
const TTL = 60_000;

interface Rule { to: string; status: 301 | 302 }
let cache: { at: number; map: Map<string, Rule> } | null = null;
let inflight: Promise<void> | null = null;

const norm = (p: string) => { const x = (p.split("?")[0] || "/").toLowerCase(); return x.length > 1 ? x.replace(/\/+$/, "") : x; };

async function refresh(): Promise<void> {
  try {
    const res = await fetch(`${API}/public/redirects`, { signal: AbortSignal.timeout(2500), cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    const rows: { from_path?: string; to_path?: string; code?: number | string }[] = Array.isArray(data) ? data : data.items ?? [];
    const map = new Map<string, Rule>();
    for (const r of rows) {
      if (!r.from_path || !r.to_path || !r.from_path.startsWith("/") || norm(r.from_path) === norm(r.to_path)) continue;
      map.set(norm(r.from_path), { to: r.to_path, status: Number(r.code) === 302 ? 302 : 301 });
    }
    cache = { at: Date.now(), map };
  } catch {
    cache = { at: Date.now() - TTL + 10_000, map: cache?.map ?? new Map() }; // keep old rules, retry in ~10s
  }
}
async function lookup(path: string): Promise<Rule | undefined> {
  const fresh = cache && Date.now() - cache.at < TTL;
  if (!cache) { inflight ??= refresh().finally(() => { inflight = null; }); await inflight; }
  else if (!fresh) { inflight ??= refresh().finally(() => { inflight = null; }); } // serve stale, refresh in background
  return cache?.map.get(norm(path));
}

/* ---------- dynamic-slug existence check (see note 3 above) ---------- */
const EXIST_TTL = 20_000;
const existCache = new Map<string, { at: number; found: boolean }>();
const existInflight = new Map<string, Promise<boolean>>();
// Real top-level (site)/(auth) routes: a single-segment path with one of these names is never a CMS-page slug.
const RESERVED_TOP = new Set(["about", "blog", "careers", "classes", "contact", "corporate", "faq", "franchise", "free-trial", "gallery", "gym-in", "locations", "memberships", "programs", "search", "tools", "trainers", "login", "signup", "otp", "forgot-password", "reset-password", "account", "checkout"]);
// path-prefix -> public API resource name, for the two-segment "/<prefix>/<slug>" detail routes.
const DETAIL_KIND: Record<string, string> = { locations: "branches", programs: "programs", trainers: "trainers", careers: "jobs", blog: "blog" };
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,80}$/;

async function probe(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(2000), cache: "no-store" });
    return res.ok;
  } catch {
    return true; // fail-open: never 404 real content over a network hiccup
  }
}
function exists(key: string, url: string): Promise<boolean> {
  const hit = existCache.get(key);
  if (hit && Date.now() - hit.at < EXIST_TTL) return Promise.resolve(hit.found);
  let p = existInflight.get(key);
  if (!p) {
    p = probe(url).then((found) => { existCache.set(key, { at: Date.now(), found }); existInflight.delete(key); return found; });
    existInflight.set(key, p);
  }
  return p;
}
/** Returns false only when a URL belongs to a tracked dynamic-content family and was confirmed missing; true otherwise (including "not tracked" and "check failed"). */
async function contentExists(pathname: string): Promise<boolean> {
  const seg = pathname.split("/").filter(Boolean);
  if (seg.length === 2) {
    const kind = DETAIL_KIND[seg[0]];
    if (!kind || !SLUG_RE.test(seg[1])) return true;
    return exists(`${kind}:${seg[1]}`, `${API}/public/${kind}/${encodeURIComponent(seg[1])}`);
  }
  if (seg.length === 1) {
    const slug = seg[0];
    if (RESERVED_TOP.has(slug) || !SLUG_RE.test(slug)) return true;
    return exists(`pages:${slug}`, `${API}/public/pages/${encodeURIComponent(slug)}`);
  }
  return true;
}

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    const headers = new Headers(req.headers);
    headers.set("x-fmf-area", "admin");
    return NextResponse.next({ request: { headers } });
  }

  if (pathname === "/account" || pathname.startsWith("/account/")) {
    if (req.cookies.get("fmf_session")?.value) return NextResponse.next();
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }

  const rule = await lookup(pathname);
  if (rule) {
    const dest = new URL(rule.to, req.url);
    if (!dest.search && search) dest.search = search;
    return NextResponse.redirect(dest, rule.status);
  }

  if (!(await contentExists(pathname))) {
    return NextResponse.rewrite(new URL(`/__nf${pathname}`, req.url));
  }
  return NextResponse.next();
}

export const config = {
  // Everything except framework internals, the API proxy/revalidate route and static files. `/admin/*` IS matched now
  // (see note 4 above), but only ever hits the header-stamp branch — none of the redirect/account/content-exists logic runs for it.
  matcher: ["/((?!_next/|api/|.*[.][a-zA-Z0-9]+$).*)"],
};
