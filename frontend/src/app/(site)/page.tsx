import type { Metadata } from "next";
import { BlockRenderer, DEFAULT_HOME_BLOCKS, loadBlockContext } from "@/components/site/Blocks";
import { buildMetadata } from "@/lib/seo";
import { getPage, getSettings } from "@/lib/site";

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const [page, s] = await Promise.all([getPage("home"), getSettings()]);
  const m = buildMetadata({
    seo: page?.seo, title: `${s.name} | Gym, Personal Training & Wellness in ${s.city}`, description: s.seo.description || s.description, path: "/", image: s.defaultOg,
  });
  return { ...m, title: { absolute: (page?.seo?.title || `${s.name} | Gym, Personal Training & Wellness in ${s.city}`).slice(0, 60) } };
}

export default async function HomePage() {
  const [page, settings] = await Promise.all([getPage("home"), getSettings()]);
  let blocks = page?.blocks?.length ? [...page.blocks] : [...DEFAULT_HOME_BLOCKS];
  if (!blocks.some((b) => b.type === "hero")) blocks = [{ type: "hero" }, ...blocks];
  const extraTypes = ["pillars", "training_splits", "journey", "nutrition"];
  const missing = extraTypes.filter((t) => !blocks.some((b) => b.type === t)).map((t) => ({ type: t }));
  if (missing.length) {
    const insertAt = Math.min(blocks.length, 3);
    blocks = [...blocks.slice(0, insertAt), ...missing, ...blocks.slice(insertAt)];
  }
  const ctx = await loadBlockContext(blocks, settings);
  return <BlockRenderer blocks={blocks} ctx={ctx} />;
}
