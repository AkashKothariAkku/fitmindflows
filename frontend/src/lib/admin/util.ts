import { format, formatDistanceToNow, parseISO } from "date-fns";
import { Row } from "./api";

export const cn = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");
export const getPath = (o: Row, path: string) => path.split(".").reduce((a: unknown, k) => (a == null ? a : (a as Row)[k]), o as unknown);
export const inr = (n: unknown) => n == null || n === "" ? "-" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(n));
export const num = (n: unknown) => new Intl.NumberFormat("en-IN").format(Number(n ?? 0));
export function fdate(v?: string | null, f = "dd MMM yyyy") { if (!v) return "-"; try { return format(parseISO(v), f); } catch { return String(v); } }
export const fdt = (v?: string | null) => fdate(v, "dd MMM yyyy, h:mm a");
export function ago(v?: string | null) { if (!v) return "-"; try { return formatDistanceToNow(parseISO(v), { addSuffix: true }); } catch { return String(v); } }
export const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
export const humanize = (s: string) => s.replace(/[_-]/g, " ").replace(/^\w/, (c) => c.toUpperCase());
export function toLocalInput(v?: string | null) { if (!v) return ""; try { return format(parseISO(v), "yyyy-MM-dd'T'HH:mm"); } catch { return ""; } }
export const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);
export const waLink = (phone?: string, text?: string) => { const d = (phone ?? "").replace(/\D/g, ""); const n = d.length === 10 ? "91" + d : d; return `https://wa.me/${n}${text ? `?text=${encodeURIComponent(text)}` : ""}`; };
export function debounce<T extends (...a: never[]) => void>(fn: T, ms: number) { let t: ReturnType<typeof setTimeout>; return (...a: Parameters<T>) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
export const uid = () => Math.random().toString(36).slice(2, 10);
export const STATUS_TONE: Record<string, string> = {
  active: "ok", paid: "ok", published: "ok", converted: "ok", attended: "ok", done: "ok", booked: "ok", scheduled: "info", new: "info", contacted: "warn", trial_booked: "warn",
  pending: "warn", draft: "", waitlist: "warn", frozen: "info", created: "warn", expired: "bad", cancelled: "bad", failed: "bad", lost: "bad", no_show: "bad", refunded: "warn",
};

export const pick = (o: Row | null | undefined, ...keys: string[]) => { for (const k of keys) { const v = k.split(".").reduce((a: unknown, p) => (a == null ? a : (a as Row)[p]), o as unknown); if (v !== undefined && v !== null) return v; } return undefined; };
export const asArr = (v: unknown): Row[] => (Array.isArray(v) ? v : []);
