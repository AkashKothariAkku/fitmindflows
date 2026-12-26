import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock } from "lucide-react";
import { JsonLd } from "@/components/seo/JsonLd";
import { Badge } from "@/components/ui/Card";
import { Media } from "@/components/ui/Media";
import { PostCard } from "@/components/site/Cards";
import { LeadForm } from "@/components/site/LeadForm";
import { Grid, PageHero, Section } from "@/components/site/Section";
import { fmtDate, slugify, stripHtml } from "@/lib/format";
import { abs, buildMetadata, postLd } from "@/lib/seo";
import { authorName, getPost, getPosts, getSettings } from "@/lib/site";

export const revalidate = 300;
export async function generateStaticParams() { return (await getPosts({ page_size: 50 })).items.map((p) => ({ slug: p.slug })); }
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const p = await getPost(slug);
  if (!p) return { title: "Article not found", robots: { index: false } };
  return buildMetadata({ seo: p.seo, title: p.title, description: p.excerpt || stripHtml(p.content_html), path: `/blog/${p.slug}`, image: p.cover_image, type: "article", published: p.published_at, modified: p.updated_at });
}

/** Adds ids to h2/h3 and returns a table of contents. */
function withToc(html: string) {
  const toc: { id: string; text: string; level: number }[] = [];
  const seen = new Set<string>();
  const out = html.replace(/<h([23])([^>]*)>([\s\S]*?)<\/h\1>/gi, (_m, lvl: string, attrs: string, inner: string) => {
    const text = stripHtml(inner);
    let id = slugify(text) || "section"; while (seen.has(id)) id += "-2"; seen.add(id);
    toc.push({ id, text, level: Number(lvl) });
    return `<h${lvl}${attrs.replace(/\sid="[^"]*"/, "")} id="${id}">${inner}</h${lvl}>`;
  });
  return { html: out, toc };
}

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await getPost(slug);
  if (!p) notFound();
  const [s, rel] = await Promise.all([getSettings(), getPosts({ page_size: 4, category: p.category?.slug })]);
  const related = rel.items.filter((x) => x.id !== p.id).slice(0, 3);
  const { html, toc } = withToc(p.content_html || "");
  const url = abs(`/blog/${p.slug}`);
  return (
    <>
      <JsonLd data={postLd(p, s)} />
      <PageHero eyebrow={p.category?.name} title={p.title} intro={p.excerpt}
        crumbs={[{ name: "Blog", path: "/blog" }, ...(p.category ? [{ name: p.category.name, path: `/blog/category/${p.category.slug}` }] : []), { name: p.title, path: `/blog/${p.slug}` }]}>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/60">
          {authorName(p.author) && <span>By <b className="text-white">{authorName(p.author)}</b></span>}
          <time dateTime={p.published_at}>{fmtDate(p.published_at)}</time>
          {p.reading_minutes ? <span className="flex items-center gap-1"><Clock className="h-4 w-4" aria-hidden />{p.reading_minutes} min read</span> : null}
        </p>
      </PageHero>
      <Section className="!pt-10">
        <div className="grid gap-10 lg:grid-cols-[1fr_18rem]">
          <article className="min-w-0">
            {p.cover_image && <Media src={p.cover_image} alt={p.cover_alt || p.title} ratio="aspect-[16/9]" priority sizes="(max-width:1024px) 100vw,60vw" className="mb-8" />}
            <div className="prose-fmf prose-lg" dangerouslySetInnerHTML={{ __html: html }} />
            {p.tags && p.tags.length > 0 && <ul className="mt-8 flex flex-wrap gap-2" aria-label="Tags">{p.tags.map((t) => <li key={t}><Badge>#{t}</Badge></li>)}</ul>}
            <p className="-my-2 mt-6 flex flex-wrap items-center gap-1 text-sm text-white/60">Share:
              <a className="rounded px-1.5 py-2 text-brand hover:underline" rel="noopener noreferrer" target="_blank" href={`https://wa.me/?text=${encodeURIComponent(`${p.title} ${url}`)}`}>WhatsApp</a>
              <a className="rounded px-1.5 py-2 text-brand hover:underline" rel="noopener noreferrer" target="_blank" href={`https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(p.title)}`}>X</a>
              <a className="rounded px-1.5 py-2 text-brand hover:underline" rel="noopener noreferrer" target="_blank" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`}>Facebook</a></p>
          </article>
          <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
            {toc.length > 1 && <nav aria-label="Table of contents" className="card-dark p-5"><p className="mb-3 font-display text-sm font-bold uppercase tracking-widest text-white">On this page</p>
              <ol className="space-y-2 text-sm">{toc.map((t) => <li key={t.id} className={t.level === 3 ? "pl-4" : ""}><a href={`#${t.id}`} className="text-white/60 hover:text-brand">{t.text}</a></li>)}</ol></nav>}
            <div className="glass rounded-2xl p-5"><p className="mb-3 font-display text-lg font-bold uppercase text-white">Free trial</p><LeadForm type="free_trial" dense submitLabel="Book now" whatsapp={s.whatsapp} /></div>
          </aside>
        </div>
      </Section>
      {related.length > 0 && <Section alt eyebrow="Keep reading" title="Related articles"><Grid>{related.map((r) => <PostCard key={r.id} p={r} />)}</Grid><p className="mt-6"><Link href="/blog" className="text-brand hover:underline">Browse all articles</Link></p></Section>}
    </>
  );
}
