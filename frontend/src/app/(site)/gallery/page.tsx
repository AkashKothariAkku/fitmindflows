import type { Metadata } from "next";
import { GalleryGrid } from "@/components/site/GalleryGrid";
import { PageHero, Section } from "@/components/site/Section";
import { buildMetadata } from "@/lib/seo";
import { getGallery, getPage } from "@/lib/site";

export const revalidate = 300;
export async function generateMetadata(): Promise<Metadata> {
  const p = await getPage("gallery");
  return buildMetadata({ seo: p?.seo, title: "Gym Photo Gallery", description: "Photos and videos from inside FitMindFlows gyms: training floors, classes, events and member transformations.", path: "/gallery" });
}
export default async function GalleryPage() {
  const items = await getGallery();
  return (
    <>
      <PageHero eyebrow="Gallery" title="Life at FitMindFlows" intro="Training floors, classes, community events and real transformations." crumbs={[{ name: "Gallery", path: "/gallery" }]} />
      <Section className="!pt-10">{items.length ? <GalleryGrid items={items} categories /> : <p className="text-white/60">Photos coming soon.</p>}</Section>
    </>
  );
}
