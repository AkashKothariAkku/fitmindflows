import { ogCard, OG_SIZE } from "@/lib/og";
import { getTrainer } from "@/lib/site";

export const alt = "FitMindFlows trainer";
export const size = OG_SIZE;
export const contentType = "image/png";
export const revalidate = 3600;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await getTrainer(slug);
  return ogCard({ eyebrow: "Personal trainer", title: t?.name ?? "FitMindFlows", sub: (t?.specialties ?? []).join(" · ") });
}
