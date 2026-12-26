import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check } from "lucide-react";
import { JsonLd } from "@/components/seo/JsonLd";
import { Badge } from "@/components/ui/Card";
import { buttonClass } from "@/components/ui/Button";
import { Media } from "@/components/ui/Media";
import { BranchCard, PlanCard, ProgramCard, TrainerCard } from "@/components/site/Cards";
import { LeadForm } from "@/components/site/LeadForm";
import { Grid, PageHero, Section } from "@/components/site/Section";
import { branchOpts } from "@/components/site/opts";
import { stripHtml } from "@/lib/format";
import { buildMetadata, programLd } from "@/lib/seo";
import { getBranches, getPlans, getProgram, getPrograms, getSettings, getTrainers } from "@/lib/site";

export const revalidate = 300;
export async function generateStaticParams() { return (await getPrograms()).map((p) => ({ slug: p.slug })); }

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const p = await getProgram(slug);
  if (!p) return { title: "Program not found", robots: { index: false } };
  return buildMetadata({ seo: p.seo, title: `${p.title} Classes in Jaipur`, description: p.tagline || stripHtml(p.description_html), path: `/programs/${p.slug}`, image: p.image });
}

export default async function ProgramPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await getProgram(slug);
  if (!p) notFound();
  const [s, all, branches, trainers, plans] = await Promise.all([getSettings(), getPrograms(), getBranches(), getTrainers(), getPlans()]);
  const related = all.filter((x) => x.id !== p.id && (x.category === p.category || true)).slice(0, 3);
  const at = p.branches?.length ? p.branches : branches;
  const benefits = (p.benefits ?? []).map((b) => (typeof b === "string" ? { title: b } : b));
  return (
    <>
      <JsonLd data={programLd(p, s)} />
      <PageHero eyebrow={p.category} title={p.title} intro={p.tagline} crumbs={[{ name: "Programs", path: "/programs" }, { name: p.title, path: `/programs/${p.slug}` }]}>
        <div className="flex flex-wrap items-center gap-3">{p.level && <Badge tone="brand">{p.level}</Badge>}{p.duration && <Badge>{p.duration}</Badge>}<Link href="/free-trial" className={buttonClass({ size: "lg" })}>Try it free</Link></div>
      </PageHero>
      <Section>
        <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr]">
          <div>
            {p.description_html && <div className="prose-fmf" dangerouslySetInnerHTML={{ __html: p.description_html }} />}
            {benefits.length > 0 && (<>
              <h2 className="mb-5 mt-10 font-display text-2xl font-bold uppercase text-white">What you get</h2>
              <ul className="grid gap-3 sm:grid-cols-2">{benefits.map((b) => <li key={b.title} className="flex gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-4"><Check className="mt-0.5 h-5 w-5 shrink-0 text-brand" aria-hidden /><span><span className="block font-semibold text-white">{b.title}</span>{b.description && <span className="text-sm text-white/60">{b.description}</span>}</span></li>)}</ul></>)}
          </div>
          <div className="space-y-6 lg:sticky lg:top-24 lg:self-start">
            <Media src={p.image} alt={`${p.title} session at ${s.name}`} ratio="aspect-[4/3]" priority sizes="(max-width:1024px) 100vw,40vw" />
            <div className="glass rounded-3xl p-6"><h2 className="mb-4 font-display text-xl font-bold uppercase text-white">Book a free {p.title} trial</h2>
              <LeadForm type="free_trial" dense branches={branchOpts(at)} defaultProgram={p.id} whatsapp={s.whatsapp} /></div>
          </div>
        </div>
      </Section>
      {at.length > 0 && <Section alt eyebrow="Where to train" title={`${p.title} near you`}><Grid>{at.slice(0, 3).map((b) => <BranchCard key={b.id} b={b} />)}</Grid></Section>}
      {trainers.length > 0 && <Section eyebrow="Coaches" title="Learn from the best"><Grid cols={4}>{trainers.slice(0, 4).map((t) => <TrainerCard key={t.id} t={t} />)}</Grid></Section>}
      {plans.length > 0 && <Section alt eyebrow="Memberships" title="Start today"><Grid cols={4} className="!grid-cols-1 sm:!grid-cols-2 lg:!grid-cols-4">{plans.slice(0, 4).map((x) => <PlanCard key={x.id} p={x} />)}</Grid></Section>}
      {related.length > 0 && <Section eyebrow="Keep exploring" title="Related programs"><Grid>{related.map((x) => <ProgramCard key={x.id} p={x} />)}</Grid></Section>}
    </>
  );
}
