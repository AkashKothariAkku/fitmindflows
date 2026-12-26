import { ogCard, OG_SIZE } from "@/lib/og";
import { getBranch } from "@/lib/site";

export const alt = "FitMindFlows gym location";
export const size = OG_SIZE;
export const contentType = "image/png";
export const revalidate = 3600;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const b = await getBranch(slug);
  return ogCard({ eyebrow: "Gym in Jaipur", title: b?.name ?? "FitMindFlows", sub: b?.address });
}
