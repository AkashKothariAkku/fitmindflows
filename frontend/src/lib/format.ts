export const inr = (n: number | null | undefined) =>
  n == null ? "" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

export function fmtDate(d?: string | Date | null, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) {
  if (!d) return "";
  const dt = typeof d === "string" ? new Date(d) : d;
  return Number.isNaN(dt.getTime()) ? "" : new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", ...opts }).format(dt);
}
export const fmtTime = (d?: string | null) => fmtDate(d, { hour: "numeric", minute: "2-digit", hour12: true });

export function durationLabel(days: number) {
  if (days <= 1) return "Day pass";
  if (days % 365 === 0) return days === 365 ? "1 year" : `${days / 365} years`;
  if (days >= 28 && days % 30 <= 2) { const m = Math.round(days / 30); return m === 1 ? "1 month" : `${m} months`; }
  if (days % 7 === 0) return `${days / 7} weeks`;
  return `${days} days`;
}
export const slugify = (s: string) => s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
export const stripHtml = (h = "") => h.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
export const truncate = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…");
export const pct = (mrp?: number | null, price?: number) => (mrp && price && mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0);
export function daysBetween(a: string | Date, b: string | Date) {
  return Math.ceil((new Date(b).getTime() - new Date(a).getTime()) / 86400000);
}
export const waLink = (num?: string, text = "Hi FitMindFlows, I would like to know more.") => {
  if (!num) return "";
  const d = num.replace(/\D/g, "").replace(/^0+/, "");
  return `https://wa.me/${d.length === 10 ? "91" + d : d}?text=${encodeURIComponent(text)}`;
};
export const telLink = (n?: string) => (n ? `tel:${n.replace(/[^\d+]/g, "")}` : "");
export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export const DAY_LABEL: Record<string, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };
