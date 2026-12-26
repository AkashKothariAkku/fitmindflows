import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/api";
import { deriveAreas, getBlogCategories, getBranches, getSitemap } from "@/lib/site";

export const revalidate = 3600;
const STATIC: [string, number][] = [["/", 1], ["/locations", 0.9], ["/programs", 0.9], ["/memberships", 0.9], ["/classes", 0.7], ["/trainers", 0.7], ["/free-trial", 0.8], ["/about", 0.6], ["/contact", 0.6], ["/faq", 0.5], ["/gallery", 0.4], ["/blog", 0.7], ["/corporate", 0.6], ["/franchise", 0.6], ["/careers", 0.4], ["/tools", 0.5], ["/tools/bmi-calculator", 0.4], ["/tools/calorie-calculator", 0.4]];
const BLOCKED = /^\/(admin|account|api|checkout|login|signup|forgot-password|reset-password|otp|search)(\/|$)/;

const toPath = (u: string) => { try { return new URL(u, SITE_URL).pathname.replace(/(.)\/$/, "$1"); } catch { return u; } };

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [entries, branches, cats] = await Promise.all([getSitemap(), getBranches(), getBlogCategories()]);
  const map = new Map<string, MetadataRoute.Sitemap[number]>();
  const add = (path: string, lastModified?: string, priority?: number, changeFrequency?: "daily" | "weekly" | "monthly") => {
    if (BLOCKED.test(path) || map.has(path)) return;
    const d = lastModified ? new Date(lastModified) : undefined;
    map.set(path, { url: `${SITE_URL}${path === "/" ? "" : path}`, lastModified: d && !Number.isNaN(d.getTime()) ? d : undefined, priority, changeFrequency });
  };
  for (const e of entries) add(toPath(e.url || e.path || e.loc || ""), e.lastmod || e.updated_at, e.priority, e.changefreq as never);
  for (const [p, pr] of STATIC) add(p, undefined, pr, pr >= 0.9 ? "weekly" : "monthly");
  for (const a of deriveAreas(branches)) add(`/gym-in/${a.slug}`, undefined, 0.6, "monthly");
  for (const c of cats) add(`/blog/category/${c.slug}`, undefined, 0.4, "weekly");
  return [...map.values()];
}
