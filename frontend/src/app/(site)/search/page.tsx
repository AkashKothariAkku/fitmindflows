import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { PageHero, Section } from "@/components/site/Section";
import { getJson } from "@/lib/api";
import { stripHtml, truncate } from "@/lib/format";

export const metadata: Metadata = { title: "Search", robots: { index: false, follow: true }, alternates: { canonical: "/search" } };
interface Hit { type: string; title: string; href: string; excerpt?: string }

const HREF: Record<string, (r: Record<string, any>) => string> = {
  branches: (r) => `/locations/${r.slug}`, programs: (r) => `/programs/${r.slug}`, trainers: (r) => `/trainers/${r.slug}`,
  blog: (r) => `/blog/${r.slug}`, posts: (r) => `/blog/${r.slug}`, jobs: (r) => `/careers/${r.slug}`, pages: (r) => `/${r.slug}`, plans: () => "/memberships",
};
/** Search response shape is not fixed in the spec: accept a flat list with type/url, or an object grouped by resource. */
function normalize(raw: unknown): Hit[] {
  const out: Hit[] = [];
  const push = (type: string, r: Record<string, any>) => {
    const href = r.url || r.path || (HREF[type] ? HREF[type](r) : r.slug ? `/${r.slug}` : "");
    if (href) out.push({ type: type.replace(/s$/, ""), title: r.title || r.name || r.question || r.slug, href, excerpt: truncate(stripHtml(r.excerpt || r.description || r.tagline || r.address || ""), 140) });
  };
  if (Array.isArray(raw)) raw.forEach((r) => push(r.type ?? "page", r));
  else if (raw && typeof raw === "object") {
    const o = raw as Record<string, any>;
    if (Array.isArray(o.items)) o.items.forEach((r: any) => push(r.type ?? "page", r));
    for (const [k, v] of Object.entries(o.results ?? o)) if (Array.isArray(v) && k !== "items") v.forEach((r) => push(k, r));
  }
  return out.filter((h) => h.title);
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const term = q.trim().slice(0, 100);
  const hits = term ? normalize(await getJson<unknown>(`/public/search?q=${encodeURIComponent(term)}`, { revalidate: 60, tags: ["search"] })) : [];
  return (
    <>
      <PageHero title="Search" intro="Find programs, gyms, trainers and articles." crumbs={[{ name: "Search", path: "/search" }]} />
      <Section className="!pt-10">
        <form role="search" action="/search" className="relative max-w-2xl">
          <label htmlFor="q" className="sr-only">Search FitMindFlows</label>
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-white/60" aria-hidden />
          <input id="q" name="q" defaultValue={term} type="search" placeholder="Search yoga, weight loss, Malviya Nagar..." className="field h-14 rounded-full pl-12 text-base" />
        </form>
        {term && <p className="mt-6 text-sm text-white/60" role="status">{hits.length} result{hits.length === 1 ? "" : "s"} for &ldquo;{term}&rdquo;</p>}
        <ul className="mt-4 max-w-3xl space-y-3">{hits.map((h, i) => <li key={i}><Link href={h.href} className="card-dark block p-5"><span className="text-xs font-semibold uppercase tracking-widest text-brand">{h.type}</span><span className="mt-1 block font-display text-lg font-bold text-white">{h.title}</span>{h.excerpt && <span className="mt-1 block text-sm text-white/60">{h.excerpt}</span>}</Link></li>)}</ul>
        {term && hits.length === 0 && <p className="mt-6 text-white/60">No results. Try another keyword or browse our <Link className="text-brand underline" href="/programs">programs</Link>.</p>}
      </Section>
    </>
  );
}
