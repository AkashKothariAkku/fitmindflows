import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/seo/JsonLd";
import { BranchCard, PlanCard, ProgramCard } from "@/components/site/Cards";
import { LeadForm } from "@/components/site/LeadForm";
import { Grid, PageHero, Section } from "@/components/site/Section";
import { branchOpts } from "@/components/site/opts";
import { amenityName, deriveAreas, getBranches, getPlans, getPrograms, getSettings } from "@/lib/site";
import { abs, branchLd, buildMetadata } from "@/lib/seo";

export const revalidate = 600;
export async function generateStaticParams() { return deriveAreas(await getBranches()).map((a) => ({ area: a.slug })); }

async function load(slug: string) {
  const [branches, s] = await Promise.all([getBranches(), getSettings()]);
  const areas = deriveAreas(branches);
  return { area: areas.find((a) => a.slug === slug), areas, s, branches };
}
export async function generateMetadata({ params }: { params: Promise<{ area: string }> }): Promise<Metadata> {
  const { area: slug } = await params;
  const { area, s } = await load(slug);
  if (!area) return { title: "Not found", robots: { index: false } };
  return buildMetadata({ title: `Best Gym in ${area.name}, ${s.city}`, description: `Looking for the best gym in ${area.name}, ${s.city}? ${s.name} offers personal training, group classes, modern equipment and a free trial. Visit ${area.branches[0].name}.`, path: `/gym-in/${area.slug}`, image: area.branches[0].hero_image });
}

export default async function AreaPage({ params }: { params: Promise<{ area: string }> }) {
  const { area: slug } = await params;
  const { area, areas, s } = await load(slug);
  if (!area) notFound();
  const [plans, programs] = await Promise.all([getPlans(), getPrograms()]);
  const b0 = area.branches[0];
  const amen = [...new Set(area.branches.flatMap((b) => (b.amenities ?? []).map(amenityName)))].slice(0, 8);
  const minPrice = plans.length ? Math.min(...plans.map((p) => p.price)) : undefined;
  const others = areas.filter((a) => a.slug !== area.slug).slice(0, 8);
  return (
    <>
      <JsonLd data={[...area.branches.map((b) => branchLd(b, s, minPrice)), { "@context": "https://schema.org", "@type": "ItemList", name: `Gyms in ${area.name}`, itemListElement: area.branches.map((b, i) => ({ "@type": "ListItem", position: i + 1, url: abs(`/locations/${b.slug}`) })) }]} />
      <PageHero eyebrow={`${area.name} · ${s.city}`} title={`Best gym in ${area.name}, ${s.city}`} intro={`${s.name} brings coach-led training, strength and cardio zones and small-group classes to ${area.name}. Start with a free trial.`}
        crumbs={[{ name: "Locations", path: "/locations" }, { name: `Gym in ${area.name}`, path: `/gym-in/${area.slug}` }]}>
        <Link href="#free-pass" className="inline-flex h-12 items-center rounded-full bg-brand px-8 font-semibold text-ink">Get free pass</Link>
      </PageHero>
      <Section>
        <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr]">
          <div className="prose-fmf">
            <h2>Why train at {s.name} in {area.name}?</h2>
            <p>{b0.name} is located at {b0.address}{b0.pincode ? `, ${b0.pincode}` : ""}, making it an easy commute for residents and professionals around {area.name}. {b0.description ? b0.description.replace(/<[^>]+>/g, "") : ""}</p>
            {amen.length > 0 && <><h3>Facilities</h3><ul>{amen.map((a) => <li key={a}>{a}</li>)}</ul></>}
            {minPrice && <p>Memberships start from ₹{minPrice.toLocaleString("en-IN")}. <Link href="/memberships">Compare all plans</Link>.</p>}
          </div>
          <div id="free-pass" className="glass h-fit rounded-3xl p-6 lg:sticky lg:top-24"><h2 className="mb-4 font-display text-xl font-bold uppercase text-white">Free trial in {area.name}</h2><LeadForm type="free_trial" dense branches={branchOpts(area.branches)} defaultBranch={b0.id} whatsapp={s.whatsapp} /></div>
        </div>
      </Section>
      <Section alt eyebrow="Gyms near you" title={`Our gyms serving ${area.name}`}><Grid>{area.branches.map((b) => <BranchCard key={b.id} b={b} />)}</Grid></Section>
      {programs.length > 0 && <Section eyebrow="Train your way" title={`Programs in ${area.name}`}><Grid>{programs.slice(0, 3).map((p) => <ProgramCard key={p.id} p={p} />)}</Grid></Section>}
      {plans.length > 0 && <Section alt eyebrow="Pricing" title="Membership plans"><Grid cols={4} className="!grid-cols-1 sm:!grid-cols-2 lg:!grid-cols-4">{plans.slice(0, 4).map((p) => <PlanCard key={p.id} p={p} />)}</Grid></Section>}
      {others.length > 0 && <Section eyebrow="Also serving" title={`Gyms in other ${s.city} areas`}><ul className="flex flex-wrap gap-3">{others.map((a) => <li key={a.slug}><Link href={`/gym-in/${a.slug}`} className="inline-block rounded-full border border-white/15 px-5 py-2 text-sm text-white/80 hover:border-brand hover:text-brand">Gym in {a.name}</Link></li>)}</ul></Section>}
    </>
  );
}
