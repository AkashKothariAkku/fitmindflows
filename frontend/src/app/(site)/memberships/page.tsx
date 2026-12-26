import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import { Accordion } from "@/components/ui/Accordion";
import { PricingClient } from "@/components/site/PricingClient";
import { GymPillarsGrid, TrainingSplitShowcase } from "@/components/site/GymGraphics";
import { PageHero, Section } from "@/components/site/Section";
import { buildMetadata, faqLd, planLd } from "@/lib/seo";
import { getBranches, getFaqs, getPage, getPlans, getSettings } from "@/lib/site";

export const revalidate = 300;
export async function generateMetadata(): Promise<Metadata> {
  const p = await getPage("memberships");
  return buildMetadata({ seo: p?.seo, title: "Gym Membership Plans & Pricing", description: "Compare monthly, quarterly and annual gym memberships, personal training and class packs. Transparent pricing, no hidden fees. Buy online in minutes.", path: "/memberships" });
}

export default async function MembershipsPage() {
  const [plans, branches, faqs, s] = await Promise.all([getPlans(), getBranches(), getFaqs("pricing"), getSettings()]);
  return (
    <>
      {plans.length > 0 && <JsonLd data={planLd(plans, s)} />}
      {faqs.length > 0 && <JsonLd data={faqLd(faqs)} />}
      <PageHero eyebrow="Memberships" title="Pricing that respects your goals" intro="Pick a plan, apply a coupon and check out in minutes. Freeze anytime, upgrade whenever." crumbs={[{ name: "Memberships", path: "/memberships" }]} />
      <Section className="!pt-10" srTitle="Membership plans">
        {plans.length ? <PricingClient plans={plans} branches={branches.map((b) => ({ id: b.id, name: b.name }))} /> : <p className="text-white/60">Plans are being updated. Please <a href="/contact" className="text-brand underline">contact us</a> for current pricing.</p>}
      </Section>
      <GymPillarsGrid />
      <TrainingSplitShowcase />
      {faqs.length > 0 && <Section alt eyebrow="Pricing FAQ" title="Before you buy"><div className="mx-auto max-w-3xl"><Accordion items={faqs.map((f) => ({ id: f.id, title: f.question, html: f.answer_html }))} /></div></Section>}
    </>
  );
}
