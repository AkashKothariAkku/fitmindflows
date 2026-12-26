import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/seo/JsonLd";
import { Badge } from "@/components/ui/Card";
import { LeadForm } from "@/components/site/LeadForm";
import { PageHero, Section } from "@/components/site/Section";
import { stripHtml } from "@/lib/format";
import { buildMetadata, jobLd } from "@/lib/seo";
import { getJob, getJobs, getSettings } from "@/lib/site";

export const revalidate = 300;
export async function generateStaticParams() { return (await getJobs()).map((j) => ({ slug: j.slug })); }
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const j = await getJob(slug);
  if (!j) return { title: "Job not found", robots: { index: false } };
  return buildMetadata({ title: `${j.title} - Jobs in ${j.location || "Jaipur"}`, description: stripHtml(j.description_html) || `Apply for ${j.title} at FitMindFlows.`, path: `/careers/${j.slug}` });
}
export default async function JobPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const j = await getJob(slug);
  if (!j) notFound();
  const s = await getSettings();
  return (
    <>
      <JsonLd data={jobLd(j, s)} />
      <PageHero eyebrow={j.dept} title={j.title} crumbs={[{ name: "Careers", path: "/careers" }, { name: j.title, path: `/careers/${j.slug}` }]}>
        <div className="flex gap-2">{j.location && <Badge>{j.location}</Badge>}{j.type && <Badge tone="brand">{j.type}</Badge>}</div>
      </PageHero>
      <Section>
        <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr]">
          <div className="prose-fmf" dangerouslySetInnerHTML={{ __html: j.description_html || "" }} />
          <div id="apply" className="glass h-fit rounded-3xl p-6 lg:sticky lg:top-24"><h2 className="mb-4 font-display text-xl font-bold uppercase text-white">Apply now</h2>
            <LeadForm type="career" dense requireEmail showMessage submitLabel="Submit application" success="Application received. We will be in touch if there is a fit." />
            <p className="mt-3 text-xs text-white/60">Upload your resume or share a link to it and your portfolio.</p></div>
        </div>
      </Section>
    </>
  );
}
