import type { Paginated } from "./types";

const IS_PROD = process.env.NODE_ENV === "production";
const PROD_BACKEND = "http://3.109.200.93:8000/api/v1";

/** Server-side API base (can differ from the browser base inside Docker). */
export const API_URL = (process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || (process.env.VERCEL ? PROD_BACKEND : "http://localhost:8000/api/v1")).replace(/\/$/, "");
/** Browser-side API base (relative /api/v1 in production so HTTPS -> HTTP proxy works with zero mixed-content). */
export const PUBLIC_API_URL = (process.env.NEXT_PUBLIC_API_URL || (IS_PROD ? "/api/v1" : "http://localhost:8000/api/v1")).replace(/\/$/, "");
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL ? "https://www.fitmindflows.com" : "http://localhost:3000")).replace(/\/$/, "");

type Q = Record<string, string | number | boolean | undefined | null>;
export const qs = (q?: Q) => {
  if (!q) return "";
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

/** Cache tags follow the resource name so the backend can call /api/revalidate with {tags:["branches"]}. */
export function tagsFor(path: string): string[] {
  const parts = path.replace(/^\/public\//, "").split("?")[0].split("/").filter(Boolean);
  if (!parts.length) return [];
  const t = [parts[0]];
  if (parts[1]) t.push(`${parts[0]}:${parts[1]}`);
  return t;
}

/** Server-side GET against /public/*. Never throws: returns null on any failure so pages render fallbacks. */
export async function getJson<T>(path: string, opts: { revalidate?: number | false; tags?: string[] } = {}): Promise<T | null> {
  try {
    const res = await fetch(`${API_URL}${path}`, {
      headers: { Accept: "application/json" },
      next: { revalidate: opts.revalidate ?? 300, tags: opts.tags ?? tagsFor(path) },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** Accepts `T[]`, `{items: T[]}` or `{data: T[]}`. */
export function toList<T>(x: unknown): T[] {
  if (Array.isArray(x)) return x as T[];
  if (x && typeof x === "object") {
    const o = x as Record<string, unknown>;
    if (Array.isArray(o.items)) return o.items as T[];
    if (Array.isArray(o.data)) return o.data as T[];
    if (Array.isArray(o.results)) return o.results as T[];
  }
  return [];
}
export function toPage<T>(x: unknown, page = 1, size = 20): Paginated<T> {
  const items = toList<T>(x);
  const o = (x && typeof x === "object" && !Array.isArray(x) ? x : {}) as Record<string, number>;
  return { items, total: o.total ?? items.length, page: o.page ?? page, page_size: o.page_size ?? size };
}
