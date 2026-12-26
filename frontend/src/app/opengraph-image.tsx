import { ogCard, OG_SIZE } from "@/lib/og";
import { getSettings } from "@/lib/site";

export const alt = "FitMindFlows";
export const size = OG_SIZE;
export const contentType = "image/png";
export const revalidate = 3600;

export default async function Image() {
  const s = await getSettings();
  return ogCard({ title: s.tagline, sub: s.description });
}
