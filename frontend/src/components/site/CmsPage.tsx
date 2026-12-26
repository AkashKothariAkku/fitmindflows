import type { Metadata } from "next";
import type { ReactNode } from "react";
import { buildMetadata } from "@/lib/seo";
import { getPage, getSettings } from "@/lib/site";
import { stripHtml } from "@/lib/format";
import { BlockRenderer, loadBlockContext } from "./Blocks";
import { PageHero } from "./Section";

export async function cmsMetadata(slug: string, title: string, description: string, path = `/${slug}`): Promise<Metadata> {
  const p = await getPage(slug);
  return buildMetadata({ seo: p?.seo, title: p?.seo?.title ? undefined : p?.title || title, description, path });
}

/**
 * Renders a CMS `pages` document. If it has no hero block we render a PageHero (single h1).
 * `before`/`after` slots let a route add a form or fallback content around the CMS blocks.
 */
export async function CmsPage({ slug, title, intro, path = `/${slug}`, before, after, fallback }: {
  slug: string; title: string; intro?: string; path?: string; before?: ReactNode; after?: ReactNode; fallback?: ReactNode
}) {
  const [page, settings] = await Promise.all([getPage(slug), getSettings()]);
  const blocks = page?.blocks ?? [];
  const hasHero = blocks.some((b) => b.type === "hero");
  const ctx = await loadBlockContext(blocks, settings);
  const heroTitle = page?.title || title;
  return (
    <>
      {!hasHero && <PageHero title={heroTitle} intro={intro} crumbs={[{ name: heroTitle, path }]} />}
      {before}
      {blocks.length > 0 ? <BlockRenderer blocks={blocks} ctx={ctx} /> : page?.content_html ? (
        <section className="section"><div className="container-site"><div className="prose-fmf mx-auto max-w-3xl" dangerouslySetInnerHTML={{ __html: page.content_html }} /></div></section>
      ) : fallback}
      {after}
    </>
  );
}
export const introFrom = (html?: string, n = 160) => (html ? stripHtml(html).slice(0, n) : undefined);
