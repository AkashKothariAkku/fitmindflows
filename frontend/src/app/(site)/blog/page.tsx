import type { Metadata } from "next";
import { BlogIndex } from "@/components/site/BlogIndex";
import { buildMetadata } from "@/lib/seo";
import { getPage } from "@/lib/site";

export const revalidate = 300;
export async function generateMetadata(): Promise<Metadata> {
  const p = await getPage("blog");
  return buildMetadata({ seo: p?.seo, title: "Fitness, Nutrition & Wellness Blog", description: "Workout guides, nutrition tips, weight loss advice and mental wellness articles from the FitMindFlows coaching team in Jaipur.", path: "/blog" });
}
export default function BlogPage() {
  return <BlogIndex title="Train smarter. Live better." intro="Coach-written guides on training, nutrition, recovery and mindset." crumbs={[{ name: "Blog", path: "/blog" }]} />;
}
