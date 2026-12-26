import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BlogIndex } from "@/components/site/BlogIndex";
import { buildMetadata } from "@/lib/seo";

export const revalidate = 300;
export async function generateMetadata({ params }: { params: Promise<{ n: string }> }): Promise<Metadata> {
  const { n } = await params;
  return buildMetadata({ title: `Blog - Page ${n}`, description: "Workout guides, nutrition tips and wellness articles from the FitMindFlows coaching team.", path: `/blog/page/${n}` });
}
export default async function BlogPageN({ params }: { params: Promise<{ n: string }> }) {
  const { n } = await params;
  const page = Number(n);
  if (!Number.isInteger(page) || page < 2) notFound();
  return <BlogIndex page={page} title="Train smarter. Live better." intro={`Articles, page ${page}.`} crumbs={[{ name: "Blog", path: "/blog" }, { name: `Page ${page}`, path: `/blog/page/${page}` }]} />;
}
