import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import { TrainerCard } from "@/components/site/Cards";
import { Reveal } from "@/components/site/Reveal";
import { Grid, PageHero, Section } from "@/components/site/Section";
import { abs, buildMetadata } from "@/lib/seo";
import { getPage, getTrainers } from "@/lib/site";

export const revalidate = 300;
export async function generateMetadata(): Promise<Metadata> {
  const p = await getPage("trainers");
  return buildMetadata({ seo: p?.seo, title: "Personal Trainers & Coaches", description: "Meet the certified personal trainers and coaches at FitMindFlows. Strength, weight loss, yoga, nutrition and mental wellness experts in Jaipur.", path: "/trainers" });
}
export default async function TrainersPage() {
  const trainers = await getTrainers();
  return (
    <>
      <JsonLd data={{ "@context": "https://schema.org", "@type": "ItemList", itemListElement: trainers.map((t, i) => ({ "@type": "ListItem", position: i + 1, url: abs(`/trainers/${t.slug}`), name: t.name })) }} />
      <PageHero eyebrow="Coaches" title="Certified trainers who care" intro="Real experience, proven methods, and a genuine interest in your progress." crumbs={[{ name: "Trainers", path: "/trainers" }]} />
      <Section className="!pt-10" srTitle="Our trainers">{trainers.length ? <Grid cols={4}>{trainers.map((t) => <Reveal key={t.id}><TrainerCard t={t} /></Reveal>)}</Grid> : <p className="text-white/60">Our trainer roster is being updated.</p>}</Section>
    </>
  );
}
