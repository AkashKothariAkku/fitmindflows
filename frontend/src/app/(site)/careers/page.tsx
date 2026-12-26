import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Briefcase, MapPin } from "lucide-react";
import { Badge } from "@/components/ui/Card";
import { CmsPage, cmsMetadata } from "@/components/site/CmsPage";
import { Section } from "@/components/site/Section";
import { getJobs } from "@/lib/site";

export const revalidate = 300;
export const generateMetadata = (): Promise<Metadata> => cmsMetadata("careers", "Careers at FitMindFlows", "Join the FitMindFlows team in Jaipur. Open roles for trainers, front desk, sales and wellness coaches.");

export default async function CareersPage() {
  const jobs = await getJobs();
  return (
    <CmsPage slug="careers" title="Build your career in fitness" intro="Join a team that is changing how Jaipur trains, eats and recovers."
      after={<Section eyebrow="Open roles" title="Current openings">
        {jobs.length ? <ul className="grid gap-4">{jobs.map((j) => (
          <li key={j.id}><Link href={`/careers/${j.slug}`} className="card-dark group flex flex-col justify-between gap-3 p-6 sm:flex-row sm:items-center">
            <div><h3 className="font-display text-xl font-bold text-white">{j.title}</h3><p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-white/60">{j.location && <span className="flex items-center gap-1"><MapPin className="h-4 w-4" aria-hidden />{j.location}</span>}{j.dept && <span className="flex items-center gap-1"><Briefcase className="h-4 w-4" aria-hidden />{j.dept}</span>}</p></div>
            <div className="flex items-center gap-3">{j.type && <Badge tone="brand">{j.type}</Badge>}<ArrowRight className="h-5 w-5 text-brand transition group-hover:translate-x-1" aria-hidden /></div>
          </Link></li>))}</ul>
          : <p className="text-white/60">No openings right now. Email your resume to us and we will keep it on file.</p>}
      </Section>} />
  );
}
