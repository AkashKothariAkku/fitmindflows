import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/seo/JsonLd";
import { BranchFinder } from "@/components/site/BranchFinder";
import { PageHero, Section } from "@/components/site/Section";
import { abs, buildMetadata } from "@/lib/seo";
import { deriveAreas, getBranches, getPage, getSettings } from "@/lib/site";

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const [page, s] = await Promise.all([getPage("locations"), getSettings()]);
  return buildMetadata({ seo: page?.seo, title: `Gym Locations in ${s.city}`, description: `Find a ${s.name} gym near you in ${s.city}. See opening hours, amenities, trainers, classes and book a free trial pass.`, path: "/locations" });
}

export default async function LocationsPage() {
  const [branches, s] = await Promise.all([getBranches(), getSettings()]);
  const areas = deriveAreas(branches);
  return (
    <>
      <JsonLd data={{ "@context": "https://schema.org", "@type": "ItemList", itemListElement: branches.map((b, i) => ({ "@type": "ListItem", position: i + 1, url: abs(`/locations/${b.slug}`), name: b.name })) }} />
      <PageHero eyebrow="Find your gym" title={<>Gym locations in {s.city}</>} intro="Pick the branch closest to home or work. Every location offers a free trial pass." crumbs={[{ name: "Locations", path: "/locations" }]} />
      <Section className="!pt-10" srTitle="All gym locations"><BranchFinder branches={branches} /></Section>
      {areas.length > 0 && (
        <Section alt eyebrow="Areas we serve" title={`Gyms across ${s.city}`}>
          <ul className="flex flex-wrap gap-3">{areas.map((a) => <li key={a.slug}><Link href={`/gym-in/${a.slug}`} className="inline-block rounded-full border border-white/15 px-5 py-2 text-sm text-white/80 hover:border-brand hover:text-brand">Best gym in {a.name}, {s.city}</Link></li>)}</ul>
        </Section>
      )}
    </>
  );
}
