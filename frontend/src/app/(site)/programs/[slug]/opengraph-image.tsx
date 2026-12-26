import { ogCard, OG_SIZE } from "@/lib/og";
import { getProgram } from "@/lib/site";

export const alt = "FitMindFlows program";
export const size = OG_SIZE;
export const contentType = "image/png";
export const revalidate = 3600;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await getProgram(slug);
  return ogCard({ eyebrow: p?.category ?? "Program", title: p?.title ?? "FitMindFlows", sub: p?.tagline });
}
