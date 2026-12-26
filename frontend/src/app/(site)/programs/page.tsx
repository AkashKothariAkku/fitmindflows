import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import { ProgramCard } from "@/components/site/Cards";
import { GymPillarsGrid, TrainingSplitShowcase } from "@/components/site/GymGraphics";
import { Reveal } from "@/components/site/Reveal";
import { Grid, PageHero, Section } from "@/components/site/Section";
import { abs, buildMetadata } from "@/lib/seo";
import { getPage, getPrograms, getSettings } from "@/lib/site";

export const revalidate = 300;
export async function generateMetadata(): Promise<Metadata> {
  const p = await getPage("programs");
  return buildMetadata({ seo: p?.seo, title: "Fitness Programs & Classes", description: "Strength, HIIT, yoga, zumba, personal training, nutrition and corporate wellness programs. Find the training style that fits your goals.", path: "/programs" });
}

export default async function ProgramsPage() {
  const [programs, s] = await Promise.all([getPrograms(), getSettings()]);
  const cats = [...new Set(programs.map((p) => p.category).filter(Boolean))] as string[];
  return (
    <>
      <JsonLd data={{ "@context": "https://schema.org", "@type": "ItemList", itemListElement: programs.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: abs(`/programs/${p.slug}`), name: p.title })) }} />
      <PageHero eyebrow="Train your way" title="Programs for every goal" intro={`From fat loss and strength to yoga and stress relief. Every ${s.name} program is coach-led and built around you.`} crumbs={[{ name: "Programs", path: "/programs" }]} />
      {cats.length > 0 ? cats.map((c) => (
        <Section key={c} title={<span className="capitalize">{c}</span>} className="!py-10">
          <Grid>{programs.filter((p) => p.category === c).map((p) => <Reveal key={p.id}><ProgramCard p={p} /></Reveal>)}</Grid>
        </Section>
      )) : <Section srTitle="All programs"><Grid>{programs.map((p) => <ProgramCard key={p.id} p={p} />)}</Grid></Section>}
      {programs.length === 0 && <Section><p className="text-white/60">Programs are being updated. Please check back soon.</p></Section>}
      <TrainingSplitShowcase />
      <GymPillarsGrid />
    </>
  );
}
