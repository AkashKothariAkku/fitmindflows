import { ogCard, OG_SIZE } from "@/lib/og";
import { getPost } from "@/lib/site";

export const alt = "FitMindFlows blog";
export const size = OG_SIZE;
export const contentType = "image/png";
export const revalidate = 3600;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await getPost(slug);
  return ogCard({ eyebrow: p?.category?.name ?? "Blog", title: p?.title ?? "FitMindFlows Blog", sub: p?.excerpt });
}
