import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import { Accordion } from "@/components/ui/Accordion";
import { PageHero, Section } from "@/components/site/Section";
import { buildMetadata, faqLd } from "@/lib/seo";
import { getFaqs, getPage } from "@/lib/site";

export const revalidate = 300;
export async function generateMetadata(): Promise<Metadata> {
  const p = await getPage("faq");
  return buildMetadata({ seo: p?.seo, title: "Frequently Asked Questions", description: "Answers about FitMindFlows memberships, free trials, class booking, personal training, freezing, payments and more.", path: "/faq" });
}
export default async function FaqPage() {
  const faqs = await getFaqs();
  const cats = [...new Set(faqs.map((f) => f.category || "General"))];
  return (
    <>
      {faqs.length > 0 && <JsonLd data={faqLd(faqs)} />}
      <PageHero eyebrow="Help" title="Frequently asked questions" intro="Cannot find what you need? Call or WhatsApp us." crumbs={[{ name: "FAQ", path: "/faq" }]} />
      <Section className="!pt-10"><div className="mx-auto max-w-3xl space-y-10">
        {cats.map((c) => (<div key={c}><h2 className="mb-4 font-display text-2xl font-bold uppercase text-white">{c}</h2><Accordion items={faqs.filter((f) => (f.category || "General") === c).map((f) => ({ id: f.id, title: f.question, html: f.answer_html }))} /></div>))}
        {faqs.length === 0 && <p className="text-white/60">FAQs are coming soon.</p>}
      </div></Section>
    </>
  );
}
