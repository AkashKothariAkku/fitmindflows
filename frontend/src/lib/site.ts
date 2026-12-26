import { getJson, qs, toList, toPage } from "./api";
import { slugify } from "./format";
import type {
  Branch, BlogCategory, BlogPost, ClassSession, Faq, GalleryItem, Job, Offer, PageDoc, Plan, Program, Redirect, SitemapEntry, Testimonial, Trainer, Paginated, Seo,
} from "./types";

/* ---------- settings ---------- */
export interface SiteSettings {
  name: string; tagline: string; description: string; logo?: string; logoLight?: string
  phone: string; whatsapp: string; email: string; address: string; city: string
  socials: Record<string, string>; topBar?: string; headerCtaLabel?: string; headerCtaHref?: string; gaId?: string; gtmId?: string; metaPixel?: string
  gst?: string; rating?: number; reviewCount?: number; defaultOg?: string; seo: Seo; razorpayKey?: string
}
export interface SiteMenuItem {
  id: string; location: string; label: string; href: string; badge_text?: string | null; sort_order: number; is_visible: boolean; open_in_new_tab: boolean;
}
export const FALLBACK_SETTINGS: SiteSettings = {
  name: "FitMindFlows", tagline: "Train the body. Free the mind.",
  description: "FitMindFlows is a Jaipur fitness studio for personal training, small-group classes, nutrition and mental wellness.",
  phone: "+91 8696610310", whatsapp: "+91 8696610310", email: "fitmindflows@gmail.com",
  address: "261, Shree Shiv Nagar, Nayla Road, Jaisinghpura Khor, Jaipur", city: "Jaipur", socials: {}, seo: {},
};

function flatten(o: unknown, prefix = "", out: Record<string, unknown> = {}) {
  if (o && typeof o === "object" && !Array.isArray(o)) {
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
      const key = prefix ? `${prefix}.${k}` : k;
      out[key] = v; // keep container too
      flatten(v, key, out);
    }
  }
  return out;
}
/** Settings may come as {key: value}, {group: {key: value}}, {settings: {...}} or [{key,value}]. We flatten to dotted keys and try many names. */
export function normalizeSettings(raw: unknown): SiteSettings {
  let src: unknown = raw;
  if (Array.isArray(raw)) src = Object.fromEntries((raw as { key: string; value: unknown }[]).map((r) => [r.key, r.value]));
  else if (raw && typeof raw === "object" && "settings" in (raw as object)) src = (raw as { settings: unknown }).settings;
  const f = flatten(src);
  const str = (...keys: string[]) => {
    for (const k of keys) {
      const hit = Object.keys(f).find((x) => x === k || x.endsWith("." + k));
      const v = hit ? f[hit] : undefined;
      if (typeof v === "string" && v.trim()) return v.trim();
      if (typeof v === "number") return String(v);
    }
    return undefined;
  };
  const socials: Record<string, string> = {};
  for (const n of ["instagram", "facebook", "youtube", "twitter", "linkedin", "x"]) {
    const v = str(`socials.${n}`, `social.${n}`, `${n}_url`, n);
    if (v?.startsWith("http")) socials[n] = v;
  }
  const d = FALLBACK_SETTINGS;
  const seoObj = (f["seo.defaults"] ?? f["seo_defaults"] ?? {}) as Seo;
  return {
    name: str("site_name", "name", "brand_name", "brand.name") ?? d.name,
    tagline: str("tagline", "site_tagline", "brand.tagline") ?? d.tagline,
    description: str("site_description", "description", "seo.defaults.description") ?? seoObj.description ?? d.description,
    logo: str("logo", "logo_url", "brand.logo"), logoLight: str("logo_light", "logo_dark"),
    phone: str("phone", "contact_phone", "contact.phone") ?? d.phone,
    whatsapp: str("whatsapp", "whatsapp_number", "contact.whatsapp") ?? str("phone", "contact.phone") ?? d.whatsapp,
    email: str("email", "contact_email", "contact.email") ?? d.email,
    address: str("address", "contact_address", "contact.address") ?? d.address,
    city: str("city", "contact.city") ?? d.city,
    socials, topBar: str("top_bar_text", "top_bar", "topbar_text"),
    headerCtaLabel: str("header_cta_label") ?? "Free trial",
    headerCtaHref: str("header_cta_href") ?? "/free-trial",
    gaId: str("ga_id", "google_analytics_id", "analytics.ga_id", "analytics.google_analytics"), gtmId: str("gtm_id", "analytics.gtm_id"),
    metaPixel: str("meta_pixel_id", "analytics.meta_pixel"), gst: str("gst_no", "gst_number", "gstin"),
    rating: Number(str("google_rating", "rating")) || undefined, reviewCount: Number(str("google_review_count", "review_count")) || undefined,
    defaultOg: str("default_og_image", "og_image") ?? seoObj.og_image, seo: seoObj, razorpayKey: str("razorpay_key_id", "razorpay_key"),
  };
}
export async function getSettings(): Promise<SiteSettings> {
  return normalizeSettings(await getJson<unknown>("/public/settings", { tags: ["settings"] }));
}
export async function getMenus(): Promise<SiteMenuItem[]> {
  try {
    return toList<SiteMenuItem>(await getJson("/public/menus", { tags: ["settings"] }));
  } catch {
    return [];
  }
}

/* ---------- content getters (all tolerant) ---------- */
export const getBranches = async () => toList<Branch>(await getJson("/public/branches", { tags: ["branches"] }));
export const getBranch = (slug: string) => getJson<Branch>(`/public/branches/${slug}`, { tags: ["branches", `branches:${slug}`] });
export const getPrograms = async () => toList<Program>(await getJson("/public/programs", { tags: ["programs"] }));
export const getProgram = (slug: string) => getJson<Program>(`/public/programs/${slug}`, { tags: ["programs", `programs:${slug}`] });
export const getPlans = async (q: { branch?: string; type?: string } = {}) => toList<Plan>(await getJson(`/public/plans${qs(q)}`, { tags: ["plans"] }));
export const getTrainers = async () => toList<Trainer>(await getJson("/public/trainers", { tags: ["trainers"] }));
export const getTrainer = (slug: string) => getJson<Trainer>(`/public/trainers/${slug}`, { tags: ["trainers", `trainers:${slug}`] });
export const getTestimonials = async () => toList<Testimonial>(await getJson("/public/testimonials", { tags: ["testimonials"] }));
export const getFaqs = async (page?: string) => toList<Faq>(await getJson(`/public/faqs${qs({ page })}`, { tags: ["faqs"] }));
export const getGallery = async (branch?: string) => toList<GalleryItem>(await getJson(`/public/gallery${qs({ branch })}`, { tags: ["gallery"] }));
export const getOffers = async () => toList<Offer>(await getJson("/public/offers/active", { tags: ["offers"], revalidate: 120 }));
export const getJobs = async () => toList<Job>(await getJson("/public/jobs", { tags: ["jobs"] }));
export const getJob = (slug: string) => getJson<Job>(`/public/jobs/${slug}`, { tags: ["jobs", `jobs:${slug}`] });
export const getPage = (slug: string) => getJson<PageDoc>(`/public/pages/${slug}`, { tags: ["pages", `pages:${slug}`] });
export const getBlogCategories = async () => toList<BlogCategory>(await getJson("/public/blog/categories", { tags: ["blog"] }));
export const getPost = (slug: string) => getJson<BlogPost>(`/public/blog/${slug}`, { tags: ["blog", `blog:${slug}`] });
export async function getPosts(q: { page?: number; page_size?: number; category?: string; q?: string } = {}): Promise<Paginated<BlogPost>> {
  return toPage<BlogPost>(await getJson(`/public/blog${qs(q)}`, { tags: ["blog"] }), q.page ?? 1, q.page_size ?? 12);
}
export const getSchedule = async (q: { branch?: string; from?: string; to?: string }) => toList<ClassSession>(await getJson(`/public/classes/schedule${qs(q)}`, { tags: ["classes"], revalidate: 60 }));
export const getSitemap = async () => toList<SitemapEntry>(await getJson("/public/sitemap", { tags: ["sitemap"] }));
export const getRedirects = async () => toList<Redirect>(await getJson("/public/redirects", { tags: ["redirects"] }));

/* ---------- helpers ---------- */
export const branchPath = (b: Pick<Branch, "slug">) => `/locations/${b.slug}`;
export const amenityName = (a: Branch["amenities"] extends (infer T)[] | undefined ? T : never) => (typeof a === "string" ? a : a.name);
export const galleryUrl = (g: string | { url: string; alt?: string }) => (typeof g === "string" ? g : g.url);
export const authorName = (a: BlogPost["author"]) => (typeof a === "string" ? a : a?.name);

/** Deterministic block payload: blocks may be {type, data:{…}} or flat {type, …}. */
export const blockData = (b: { data?: Record<string, any>; [k: string]: any }) => ({ ...b, ...(b.data ?? {}) }) as Record<string, any>;

/** Local-SEO "areas" derived from branch address parts / names, e.g. "Vaishali Nagar". */
export interface Area { slug: string; name: string; branches: Branch[] }
export function deriveAreas(branches: Branch[]): Area[] {
  const map = new Map<string, Area>();
  const skip = /^(\d|rajasthan|india|jaipur|plot|shop|no\b|floor|near|opp|behind)/i;
  for (const b of branches) {
    const cands = new Set<string>();
    const name = b.name.replace(/fit\s*mind\s*flows|gym|fitness|studio|[-–|,]/gi, " ").replace(/\s+/g, " ").trim();
    if (name && name.length > 2) cands.add(name);
    for (const part of (b.address ?? "").split(",").map((s) => s.trim())) {
      if (part.length > 3 && !skip.test(part) && !/\d{5,}/.test(part) && part.toLowerCase() !== (b.city ?? "").toLowerCase()) cands.add(part);
    }
    for (const c of cands) {
      const slug = slugify(c);
      if (!slug) continue;
      const e = map.get(slug) ?? { slug, name: c, branches: [] };
      e.branches.push(b);
      map.set(slug, e);
    }
  }
  return [...map.values()];
}

/** Open-now logic. `now` is evaluated in Asia/Kolkata. */
export function openStatus(t: Branch["timings"], now = new Date()) {
  if (!t) return { open: false, label: "Hours on request", known: false };
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now);
  const wd = parts.find((p) => p.type === "weekday")!.value.toLowerCase().slice(0, 3) as keyof NonNullable<Branch["timings"]>;
  const mins = Number(parts.find((p) => p.type === "hour")!.value) % 24 * 60 + Number(parts.find((p) => p.type === "minute")!.value);
  const toM = (s: string) => { const [h, m] = s.split(":").map(Number); return h * 60 + (m || 0); };
  const slots = t[wd] ?? [];
  for (const s of slots) if (mins >= toM(s.open) && mins < toM(s.close)) return { open: true, label: `Open now · closes ${to12(s.close)}`, known: true };
  const next = slots.find((s) => toM(s.open) > mins);
  return { open: false, label: next ? `Closed · opens ${to12(next.open)}` : "Closed today", known: true };
}
export function to12(hm: string) {
  const [h, m] = hm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}${m ? ":" + String(m).padStart(2, "0") : ""} ${h >= 12 && h < 24 ? "PM" : "AM"}`;
}
