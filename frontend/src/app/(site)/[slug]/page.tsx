import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CmsPage } from "@/components/site/CmsPage";
import { buildMetadata } from "@/lib/seo";
import { getPage } from "@/lib/site";

/** Catch-all for CMS `pages` documents: privacy, terms, refund-policy and any page created in admin. */
export const dynamic = "force-dynamic";
const OK = /^[a-z0-9][a-z0-9-]{0,80}$/;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const p = OK.test(slug) ? await getPage(slug) : null;
  if (!p) return { title: "Page not found", robots: { index: false, follow: false } };
  return buildMetadata({ seo: p.seo, title: p.title || slug, description: p.title ? `${p.title} - FitMindFlows` : undefined, path: `/${slug}` });
}
export default async function CmsCatchAll({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!OK.test(slug)) notFound();
  const p = await getPage(slug);
  if (!p) notFound();
  return <CmsPage slug={slug} title={p.title || slug} />;
}
