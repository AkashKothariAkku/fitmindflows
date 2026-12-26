import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Award, Camera } from "lucide-react";
import { JsonLd } from "@/components/seo/JsonLd";
import { Badge } from "@/components/ui/Card";
import { Media } from "@/components/ui/Media";
import { TrainerCard } from "@/components/site/Cards";
import { LeadForm } from "@/components/site/LeadForm";
import { Grid, PageHero, Section } from "@/components/site/Section";
import { branchOpts } from "@/components/site/opts";
import { stripHtml } from "@/lib/format";
import { buildMetadata, trainerLd } from "@/lib/seo";
import { getBranches, getSettings, getTrainer, getTrainers } from "@/lib/site";

export const revalidate = 300;
export async function generateStaticParams() { return (await getTrainers()).map((t) => ({ slug: t.slug })); }
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const t = await getTrainer(slug);
  if (!t) return { title: "Trainer not found", robots: { index: false } };
  return buildMetadata({ seo: t.seo, title: `${t.name} - Personal Trainer`, description: stripHtml(t.bio_html) || `${t.name} is a certified trainer at FitMindFlows specialising in ${(t.specialties ?? []).join(", ")}.`, path: `/trainers/${t.slug}`, image: t.photo, type: "profile" });
}

export default async function TrainerPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await getTrainer(slug);
  if (!t) notFound();
  const [s, branches, all] = await Promise.all([getSettings(), getBranches(), getTrainers()]);
  const others = all.filter((x) => x.id !== t.id).slice(0, 4);
  return (
    <>
      <JsonLd data={trainerLd(t)} />
      <PageHero eyebrow="Trainer" title={t.name} intro={(t.specialties ?? []).join(" · ")} crumbs={[{ name: "Trainers", path: "/trainers" }, { name: t.name, path: `/trainers/${t.slug}` }]} />
      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr]">
          <div className="space-y-6">
            <Media src={t.photo} alt={`${t.name}, trainer at ${s.name}`} ratio="aspect-[4/5]" priority sizes="(max-width:1024px) 100vw,40vw" imgClassName="object-top" />
            <div className="glass rounded-3xl p-6"><h2 className="mb-4 font-display text-xl font-bold uppercase text-white">Train with {t.name.split(" ")[0]}</h2><LeadForm type="enquiry" dense branches={branchOpts(branches)} showMessage submitLabel="Request a session" whatsapp={s.whatsapp} /></div>
          </div>
          <div>
            <div className="flex flex-wrap gap-2">{t.experience_years ? <Badge tone="brand">{t.experience_years}+ years experience</Badge> : null}{(t.specialties ?? []).map((x) => <Badge key={x}>{x}</Badge>)}</div>
            {t.bio_html && <div className="prose-fmf mt-6" dangerouslySetInnerHTML={{ __html: t.bio_html }} />}
            {(t.certifications ?? []).length > 0 && (<><h2 className="mb-4 mt-8 font-display text-2xl font-bold uppercase text-white">Certifications</h2>
              <ul className="space-y-2">{t.certifications!.map((c) => <li key={c} className="flex gap-3 text-white/80"><Award className="h-5 w-5 shrink-0 text-brand" aria-hidden />{c}</li>)}</ul></>)}
            {t.instagram && <a href={t.instagram.startsWith("http") ? t.instagram : `https://instagram.com/${t.instagram.replace("@", "")}`} rel="me noopener noreferrer" target="_blank" className="mt-6 inline-flex items-center gap-2 text-brand hover:underline"><Camera className="h-4 w-4" aria-hidden />Instagram</a>}
          </div>
        </div>
      </Section>
      {others.length > 0 && <Section alt eyebrow="Meet the team" title="More trainers"><Grid cols={4}>{others.map((x) => <TrainerCard key={x.id} t={x} />)}</Grid></Section>}
    </>
  );
}
