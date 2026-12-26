import type { Metadata } from "next";
import { Check } from "lucide-react";
import { LeadForm } from "@/components/site/LeadForm";
import { PageHero, Section } from "@/components/site/Section";
import { branchOpts, programOpts } from "@/components/site/opts";
import { buildMetadata } from "@/lib/seo";
import { getBranches, getPage, getPrograms, getSettings } from "@/lib/site";

export const revalidate = 300;
export async function generateMetadata(): Promise<Metadata> {
  const p = await getPage("free-trial");
  return buildMetadata({ seo: p?.seo, title: "Book a Free Trial Pass", description: "Claim your free trial session at FitMindFlows. Try a class or a personal training workout with no commitment. Book online in 30 seconds.", path: "/free-trial" });
}
export default async function FreeTrialPage() {
  const [branches, programs, s] = await Promise.all([getBranches(), getPrograms(), getSettings()]);
  const perks = ["Full gym floor access", "Coach-led guided session", "Fitness assessment & goal setting", "No payment, no commitment"];
  return (
    <>
      <PageHero eyebrow="On the house" title="Book your free trial" intro={`Walk into ${s.name} and experience it before you commit. Pick a branch and we will confirm your slot.`} crumbs={[{ name: "Free trial", path: "/free-trial" }]} />
      <Section className="!pt-10">
        <div className="grid gap-10 lg:grid-cols-2">
          <div><h2 className="h-section text-white">What is included</h2>
            <ul className="mt-6 space-y-4">{perks.map((p) => <li key={p} className="flex gap-3 text-lg text-white/80"><Check className="mt-1 h-5 w-5 shrink-0 text-brand" aria-hidden />{p}</li>)}</ul></div>
          <div className="glass rounded-3xl p-6 sm:p-10"><LeadForm type="free_trial" branches={branchOpts(branches)} programs={programOpts(programs)} whatsapp={s.whatsapp} /></div>
        </div>
      </Section>
    </>
  );
}
