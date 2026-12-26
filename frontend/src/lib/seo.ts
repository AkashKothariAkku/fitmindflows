import type { Metadata } from "next";
import { SITE_URL } from "./api";
import { DAYS, stripHtml, truncate } from "./format";
import type { SiteSettings } from "./site";
import { authorName, amenityName, galleryUrl } from "./site";
import type { BlogPost, Branch, Job, Plan, Program, Seo, Trainer, Faq } from "./types";

export const abs = (path: string) => (/^https?:/.test(path) ? path : `${SITE_URL}${path.startsWith("/") ? path : "/" + path}`);
export const clip = (s: string | undefined, n: number) => (s ? truncate(stripHtml(s), n) : undefined);

interface MetaInput {
  seo?: Seo | null; title?: string; description?: string; path: string; image?: string
  type?: "website" | "article" | "profile"; noindex?: boolean; published?: string; modified?: string
}
/** Build Next metadata from the DB `seo` object with fallbacks. Title excludes the brand (root template adds it). */
export function buildMetadata(m: MetaInput): Metadata {
  const hasOwn = !!m.seo?.title;
  const title = hasOwn ? truncate(m.seo!.title!, 60) : truncate(m.title || "FitMindFlows", 45);
  const description = clip(m.seo?.description || m.description, 160) || undefined;
  const canonical = m.seo?.canonical ? abs(m.seo.canonical) : abs(m.path);
  const image = m.seo?.og_image || m.image || "/opengraph-image";
  const noindex = m.noindex || m.seo?.noindex;
  return {
    title: hasOwn ? { absolute: title } : title,
    description,
    keywords: m.seo?.keywords?.length ? m.seo.keywords : undefined,
    alternates: { canonical, languages: { "en-IN": canonical } },
    robots: noindex ? { index: false, follow: false } : { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
    openGraph: {
      type: m.type === "profile" ? "profile" : m.type ?? "website", url: canonical, title, description, siteName: "FitMindFlows", locale: "en_IN",
      ...(image ? { images: [{ url: abs(image), alt: title }] } : {}),
      ...(m.type === "article" ? { publishedTime: m.published, modifiedTime: m.modified } : {}),
    },
    twitter: { card: "summary_large_image", title, description, ...(image ? { images: [abs(image)] } : {}) },
  };
}
export const noIndexMeta = (title: string): Metadata => ({ title, robots: { index: false, follow: false } });

/* ---------- JSON-LD ---------- */
type LD = Record<string, unknown>;
const compact = <T extends LD>(o: T): T => JSON.parse(JSON.stringify(o));

export function organizationLd(s: SiteSettings): LD {
  return compact({
    "@context": "https://schema.org", "@type": "Organization", "@id": `${SITE_URL}/#organization`, name: s.name, url: SITE_URL,
    logo: abs(s.logo || "/images/icon-512.png"), description: s.description, email: s.email, telephone: s.phone,
    address: { "@type": "PostalAddress", streetAddress: s.address, addressLocality: s.city, addressCountry: "IN" },
    sameAs: Object.values(s.socials),
    contactPoint: [{ "@type": "ContactPoint", telephone: s.phone, contactType: "customer service", areaServed: "IN", availableLanguage: ["en", "hi"] }],
  });
}
export function websiteLd(s: SiteSettings): LD {
  return {
    "@context": "https://schema.org", "@type": "WebSite", "@id": `${SITE_URL}/#website`, url: SITE_URL, name: s.name, inLanguage: "en-IN",
    publisher: { "@id": `${SITE_URL}/#organization` },
    potentialAction: { "@type": "SearchAction", target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/search?q={search_term_string}` }, "query-input": "required name=search_term_string" },
  };
}
export function breadcrumbLd(items: { name: string; path: string }[]): LD {
  return {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: abs(it.path) })),
  };
}
const dayName: Record<string, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };
export function branchLd(b: Branch, s: SiteSettings, minPrice?: number): LD {
  const hours = DAYS.flatMap((d) => (b.timings?.[d] ?? []).map((t) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: dayName[d], opens: t.open, closes: t.close })));
  return compact({
    "@context": "https://schema.org", "@type": ["ExerciseGym", "HealthClub"], "@id": `${abs(`/locations/${b.slug}`)}#gym`, name: b.name, url: abs(`/locations/${b.slug}`),
    description: clip(b.description, 300), telephone: b.phone || s.phone, email: b.email || s.email,
    image: [b.hero_image, ...(b.gallery ?? []).slice(0, 4).map(galleryUrl)].filter(Boolean).map((u) => abs(u as string)),
    address: { "@type": "PostalAddress", streetAddress: b.address, addressLocality: b.city || s.city, addressRegion: b.state || "Rajasthan", postalCode: b.pincode, addressCountry: "IN" },
    ...(b.lat != null && b.lng != null ? { geo: { "@type": "GeoCoordinates", latitude: b.lat, longitude: b.lng } } : {}),
    openingHoursSpecification: hours.length ? hours : undefined,
    priceRange: minPrice ? `₹${minPrice}+` : "₹₹",
    amenityFeature: (b.amenities ?? []).map((a) => ({ "@type": "LocationFeatureSpecification", name: amenityName(a), value: true })),
    ...(b.rating && b.review_count ? { aggregateRating: { "@type": "AggregateRating", ratingValue: b.rating, reviewCount: b.review_count, bestRating: 5 } } : {}),
    sameAs: Object.values(s.socials), parentOrganization: { "@id": `${SITE_URL}/#organization` },
  });
}
export const trainerLd = (t: Trainer): LD => compact({
  "@context": "https://schema.org", "@type": "Person", name: t.name, url: abs(`/trainers/${t.slug}`), image: t.photo && abs(t.photo),
  jobTitle: "Fitness Trainer", description: clip(t.bio_html, 300), knowsAbout: t.specialties, worksFor: { "@id": `${SITE_URL}/#organization` },
  sameAs: t.instagram ? [t.instagram.startsWith("http") ? t.instagram : `https://instagram.com/${t.instagram.replace("@", "")}`] : undefined,
});
export const postLd = (p: BlogPost, s: SiteSettings): LD => compact({
  "@context": "https://schema.org", "@type": "BlogPosting", headline: truncate(p.title, 110), description: clip(p.excerpt || p.content_html, 200),
  image: p.cover_image ? [abs(p.cover_image)] : undefined, datePublished: p.published_at, dateModified: p.updated_at || p.published_at,
  mainEntityOfPage: { "@type": "WebPage", "@id": abs(`/blog/${p.slug}`) }, inLanguage: "en-IN",
  author: { "@type": "Person", name: authorName(p.author) || s.name }, publisher: { "@id": `${SITE_URL}/#organization` },
  keywords: p.tags?.join(", "), articleSection: p.category?.name,
});
export const faqLd = (faqs: Faq[]): LD => ({
  "@context": "https://schema.org", "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer_html } })),
});
export function planLd(plans: Plan[], s: SiteSettings): LD {
  return {
    "@context": "https://schema.org", "@type": "ItemList", name: `${s.name} memberships`,
    itemListElement: plans.map((p, i) => ({
      "@type": "ListItem", position: i + 1,
      item: { "@type": "Product", name: p.name, description: p.description, brand: { "@type": "Brand", name: s.name },
        offers: { "@type": "Offer", price: p.price, priceCurrency: "INR", availability: "https://schema.org/InStock", url: abs("/memberships"), seller: { "@id": `${SITE_URL}/#organization` } } },
    })),
  };
}
export const programLd = (p: Program, s: SiteSettings): LD => compact({
  "@context": "https://schema.org", "@type": "Course", name: p.title, description: clip(p.description_html || p.tagline, 300), url: abs(`/programs/${p.slug}`),
  image: p.image && abs(p.image), provider: { "@type": "Organization", name: s.name, sameAs: SITE_URL }, educationalLevel: p.level, timeRequired: p.duration,
  hasCourseInstance: { "@type": "CourseInstance", courseMode: p.category === "online" ? "online" : "onsite", location: (p.branches ?? []).map((b) => ({ "@type": "Place", name: b.name, address: b.address })) },
});
export const jobLd = (j: Job, s: SiteSettings): LD => compact({
  "@context": "https://schema.org", "@type": "JobPosting", title: j.title, description: j.description_html || j.title, datePosted: j.created_at || j.updated_at,
  employmentType: (j.type || "FULL_TIME").toUpperCase().replace(/[\s-]+/g, "_"), hiringOrganization: { "@type": "Organization", name: s.name, sameAs: SITE_URL },
  jobLocation: { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: j.location || s.city, addressCountry: "IN" } }, industry: "Fitness",
  directApply: true,
});
