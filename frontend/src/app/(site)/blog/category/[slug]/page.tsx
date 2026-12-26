import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BlogIndex } from "@/components/site/BlogIndex";
import { buildMetadata } from "@/lib/seo";
import { getBlogCategories } from "@/lib/site";

export const revalidate = 300;
export async function generateStaticParams() { return (await getBlogCategories()).map((c) => ({ slug: c.slug })); }
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const c = (await getBlogCategories()).find((x) => x.slug === slug);
  if (!c) return { title: "Category not found", robots: { index: false } };
  return buildMetadata({ title: `${c.name} Articles`, description: c.description || `Read the latest ${c.name.toLowerCase()} articles from the FitMindFlows team.`, path: `/blog/category/${c.slug}` });
}
export default async function BlogCategoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = (await getBlogCategories()).find((x) => x.slug === slug);
  if (!c) notFound();
  return <BlogIndex category={slug} page={1} title={c.name} intro={c.description || `Articles about ${c.name.toLowerCase()}.`} crumbs={[{ name: "Blog", path: "/blog" }, { name: c.name, path: `/blog/category/${c.slug}` }]} />;
}
